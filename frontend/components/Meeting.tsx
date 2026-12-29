import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Daily, { DailyCall, DailyParticipant } from '@daily-co/daily-js';
import { Maximize2, Mic, MicOff, PhoneOff } from 'lucide-react';
import { Button, cn, IconButton, SectionHead } from './UIComponents';
import { notify } from './Feedback';
import { meetingPass, meetingStatus } from '../services/groupService';
import { ApiError } from '../services/apiClient';
import type { CallParticipant, GroupLive, LiveEvent } from '../hooks/useGroupLive';
import { Controls } from './groups/meeting/Controls';
import { Lobby } from './groups/meeting/Lobby';
import { AudioOut, isOn, playable } from './groups/meeting/media';
import { Tile } from './groups/meeting/Tile';
import { Avatar } from './groups/parts';

// Group video meetings. Audio and video run on Daily (daily.co): it connects everyone through its
// own servers, so calls work on any network and stay smooth with more people. The group's live
// connection keeps who's in the call (for the Join banner and the people list), raised hands and
// reactions. Each person joins the group's private room with a short-lived pass from our server;
// their Daily id is their live connection id, so the two line up.

const formatClock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
};

interface Props {
  groupId: string;
  groupName: string;
  live: GroupLive;
  onClose: () => void;
}

/** The one call object for this page; Daily allows only one at a time. */
const callObject = () => Daily.getCallInstance() ?? Daily.createCallObject({ subscribeToTracksAutomatically: true });

export const MeetingRoom: React.FC<Props> = ({ groupId, groupName, live: group, onClose }) => {
  const [stage, setStage] = useState<'lobby' | 'joining' | 'in-call'>('lobby');
  const [available, setAvailable] = useState<boolean | null>(null);
  const [devicesWaiting, setDevicesWaiting] = useState(false);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [screen, setScreen] = useState(false);
  const [hand, setHand] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [people, setPeople] = useState<Record<string, DailyParticipant>>({});
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [reactions, setReactions] = useState<Record<string, string>>({});
  const call = useRef<DailyCall | null>(null);
  const groupRef = useRef(group);
  groupRef.current = group;

  const refresh = useCallback(() => {
    const c = call.current;
    if (c && !c.isDestroyed()) setPeople({ ...c.participants() });
  }, []);

  // Open the camera and mic for the lobby preview, and follow everything Daily tells us.
  useEffect(() => {
    let gone = false;
    const c = callObject();
    call.current = c;
    const events = ['participant-joined', 'participant-updated', 'participant-left', 'track-started', 'track-stopped', 'joined-meeting'] as const;
    events.forEach(e => c.on(e, refresh));
    c.on('active-speaker-change', e => { if (e) setSpeaker(e.activeSpeaker.peerId); });
    c.on('camera-error', () => {
      if (gone) return;
      setCam(false);
      notify('Couldn’t use the camera. Allow it in your browser, or check that no other app is using it.', 'error');
      refresh();
    });
    c.on('error', e => { notify(e?.errorMsg ? `Meeting error: ${e.errorMsg}` : 'The meeting ran into a problem.', 'error'); });
    c.on('left-meeting', () => { if (!gone) setStage('lobby'); });
    c.on('network-quality-change', refresh);
    c.on('local-screen-share-stopped', () => {
      setScreen(false);
      groupRef.current.send({ type: 'call_update', screen: false });
    });
    // Only open the camera when meetings are set up; stop waiting if the browser never answers
    // the permission request (it can sit unanswered), and say how to allow it.
    let stuck: number | undefined;
    meetingStatus()
      .then(s => s.enabled)
      .catch(() => false)
      .then(enabled => {
        if (gone) return;
        setAvailable(enabled);
        if (!enabled) { setMic(false); setCam(false); return; }
        stuck = window.setTimeout(() => {
          if (gone || c.localVideo()) return;
          setDevicesWaiting(true);
        }, 10_000);
        c.startCamera({ startVideoOff: false, startAudioOff: false })
          .then(() => {
            if (gone) return;
            window.clearTimeout(stuck);
            setDevicesWaiting(false);
            setMic(c.localAudio());
            setCam(c.localVideo());
            refresh();
          })
          .catch(() => { if (!gone) { window.clearTimeout(stuck); setMic(false); setCam(false); } });
      });

    return () => {
      gone = true;
      window.clearTimeout(stuck);
      groupRef.current.send({ type: 'call_leave' });
      c.leave().catch(() => {}).finally(() => { c.destroy().catch(() => {}); });
      call.current = null;
    };
  }, [refresh]);

  const toggleMic = () => {
    const next = !mic;
    call.current?.setLocalAudio(next);
    setMic(next);
    if (stage === 'in-call') group.send({ type: 'call_update', mic: next });
  };

  const toggleCam = () => {
    const next = !cam;
    call.current?.setLocalVideo(next);
    setCam(next);
    if (stage === 'in-call') group.send({ type: 'call_update', cam: next });
  };

  const toggleScreen = () => {
    const c = call.current;
    if (!c) return;
    if (screen) {
      c.stopScreenShare();
      setScreen(false);
      group.send({ type: 'call_update', screen: false });
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) { notify('Screen sharing works in a desktop browser.', 'info'); return; }
    c.startScreenShare();
    setScreen(true);
    group.send({ type: 'call_update', screen: true });
  };

  const toggleHand = () => {
    setHand(!hand);
    group.send({ type: 'call_update', hand: !hand });
  };

  // Raised hands, reactions and people leaving come over the group's live connection.
  useEffect(() => group.subscribe((event: LiveEvent) => {
    if (event.type === 'call_full') { notify(`This meeting is full (${event.limit} people).`, 'error'); leaveCall(); }
    if (event.type === 'reaction_burst') {
      const id = event.connection as string;
      const value = `${event.emoji}:${Date.now()}`;
      setReactions(current => ({ ...current, [id]: value }));
      window.setTimeout(() => setReactions(current => (current[id] === value ? Object.fromEntries(Object.entries(current).filter(([k]) => k !== id)) : current)), 2600);
    }
  }), [group]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the group connection dropped and came back, it has a new id: rejoin with a fresh pass so
  // the call list and video tiles still line up.
  const joinedAs = useRef<string | null>(null);
  useEffect(() => {
    if (stage !== 'in-call' || !group.connection || !joinedAs.current || group.connection === joinedAs.current) return;
    const c = call.current;
    if (!c) return;
    (async () => {
      await c.leave().catch(() => {});
      await join();
    })();
  }, [group.connection, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async () => {
    const c = call.current;
    const me = groupRef.current.connection;
    if (!c || !me) { notify('Not connected to the group right now. Try again in a moment.', 'error'); return; }
    setStage('joining');
    try {
      const pass = await meetingPass(groupId, me);
      await c.join({ url: pass.url, token: pass.token, startVideoOff: !cam, startAudioOff: !mic });
      joinedAs.current = me;
      setStage('in-call');
      groupRef.current.send({ type: 'call_join', mic, cam });
      refresh();
    } catch (e) {
      setStage('lobby');
      notify(e instanceof ApiError ? e.message : e instanceof Error ? `Couldn’t join: ${e.message}` : 'Couldn’t join the meeting.', 'error');
    }
  };

  const leaveCall = () => {
    groupRef.current.send({ type: 'call_leave' });
    call.current?.leave().catch(() => {});
    onClose();
  };

  useEffect(() => {
    if (stage !== 'in-call') return;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Who's who: Daily has the audio and video; the group's call list has names, hands and reactions.
  const local = people.local;
  const remotes = (Object.values(people) as DailyParticipant[]).filter(p => !p.local);
  const participants = group.call.participants;
  const byConnection = new Map<string, CallParticipant>(participants.map(p => [p.connection, p]));
  const myPreview = local ? playable(local.tracks.video) : null;
  const devices = { mic, cam, onMic: toggleMic, onCam: toggleCam };

  if (stage !== 'in-call') return (
    <Lobby groupName={groupName} available={available} connected={group.connected} joining={stage === 'joining'} devicesWaiting={devicesWaiting}
      names={participants.map(p => p.name)} preview={myPreview} {...devices} onJoin={join} onClose={onClose} />
  );

  const myTile = (large = false) => {
    const sharing = local ? playable(local.tracks.screenVideo) : null;
    return (
      <Tile key="me" name={byConnection.get(group.connection ?? '')?.name ?? local?.user_name ?? 'You'} you
        track={sharing ?? (cam ? myPreview : null)} screen={Boolean(sharing)}
        mic={mic} hand={hand} speaking={speaker === local?.session_id}
        reaction={group.connection ? reactions[group.connection] : undefined} large={large} />
    );
  };
  const otherTile = (p: DailyParticipant, large = false) => {
    const info = byConnection.get(p.user_id);
    const sharing = playable(p.tracks.screenVideo);
    return (
      <Tile key={p.session_id} name={info?.name ?? p.user_name ?? 'Guest'}
        track={sharing ?? playable(p.tracks.video)} screen={Boolean(sharing)}
        mic={isOn(p.tracks.audio)} hand={Boolean(info?.hand)} speaking={speaker === p.session_id}
        weak={p.networkQualityState === 'bad'}
        reaction={reactions[p.user_id]} large={large} />
    );
  };

  const presenterId = local && playable(local.tracks.screenVideo) ? 'me' : remotes.find(p => playable(p.tracks.screenVideo))?.session_id ?? null;
  const count = remotes.length + 1;
  const audioOut = remotes.map(p => {
    const track = playable(p.tracks.audio);
    return track ? <AudioOut key={p.session_id} track={track} /> : null;
  });

  // Meetings are always dark, so faces and shared screens stand out.
  if (minimized) {
    const focus = remotes.find(p => p.session_id === speaker) ?? remotes[0];
    return createPortal(
      <section aria-label={`${groupName} meeting`} className="dark fixed right-4 top-24 z-[60] w-60 rounded-panel bg-tube p-2 text-ink lg:bottom-32 lg:right-14 lg:top-auto lg:w-72 xl:bottom-20 xl:left-[312px] xl:right-auto xl:w-64">
        {audioOut}
        <div className="grid aspect-video">{focus ? otherTile(focus) : myTile()}</div>
        <div className="flex items-center pt-1.5">
          <span className="min-w-0 flex-1 truncate pl-3 text-[15px] tabular-nums text-soft">{formatClock(elapsed)}, {count} here</span>
          <IconButton size="sm" icon={mic ? Mic : MicOff} label={mic ? 'Mute' : 'Unmute'} className="hover:bg-white/10" onClick={toggleMic} />
          <IconButton size="sm" icon={Maximize2} label="Open meeting" className="hover:bg-white/10" onClick={() => setMinimized(false)} />
          <IconButton size="sm" icon={PhoneOff} label="Leave meeting" className="hover:bg-white/10" onClick={leaveCall} />
        </div>
      </section>,
      document.body,
    );
  }

  const cols = count <= 1 ? 'grid-cols-1' : count <= 4 ? 'grid-cols-1 sm:grid-cols-2' : count <= 9 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-3 lg:grid-cols-4';

  return createPortal(
    <div className="dark fixed inset-0 z-[60] flex flex-col bg-ground text-ink" role="dialog" aria-label={`${groupName} meeting`}>
      {audioOut}
      <header className="flex shrink-0 items-center gap-3 px-4 py-3 sm:px-6">
        <h2 className="min-w-0 truncate">{groupName}</h2>
        <span className="mr-auto shrink-0 tabular-nums text-muted">{formatClock(elapsed)}</span>
        <Button variant="secondary" title="Keep the meeting in a small window and go back to the chat" onClick={() => setMinimized(true)}>Back to chat</Button>
      </header>

      <div className="relative flex min-h-0 flex-1 gap-3 px-3 pb-3 sm:px-6 sm:pb-5">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {!remotes.length && <p role="status" className="shrink-0 text-center text-muted">Waiting for others. The group sees a Join button in the chat</p>}
          {presenterId ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              <div className="grid min-h-0 min-w-0 flex-1">{presenterId === 'me' ? myTile(true) : otherTile(remotes.find(p => p.session_id === presenterId)!, true)}</div>
              <div className="flex shrink-0 gap-3 overflow-auto lg:w-56 lg:flex-col [&>div]:aspect-video [&>div]:w-48 [&>div]:shrink-0 lg:[&>div]:w-full">
                {presenterId !== 'me' && myTile()}
                {remotes.filter(p => p.session_id !== presenterId).map(p => otherTile(p))}
              </div>
            </div>
          ) : (
            <div className={cn('grid min-h-0 flex-1 auto-rows-fr gap-3', cols)}>
              {myTile(count === 1)}
              {remotes.map(p => otherTile(p, count <= 2))}
            </div>
          )}
        </div>

        {showPeople && (
          <aside aria-label="People" className="overflow-y-auto rounded-[28px] bg-panel p-6 max-md:absolute max-md:inset-x-3 max-md:bottom-3 max-md:top-0 md:w-80 md:shrink-0">
            <SectionHead title={`People, ${count}`} action={<Button size="sm" variant="secondary" aria-label="Close people" onClick={() => setShowPeople(false)}>Close</Button>} />
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-4">
              {participants.map(p => {
                const facts = [p.hand && 'Hand raised', !p.mic && 'Muted', !p.cam && 'Camera off'].filter(Boolean);
                return (
                  <li key={p.connection} className="flex items-center gap-3">
                    <Avatar name={p.name} />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate">{p.name}{p.connection === group.connection && ' (you)'}</span>
                      {facts.length > 0 && <span className="text-[15px] text-muted">{facts.join(', ')}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      <Controls {...devices} screen={screen} hand={hand} people={showPeople} onScreen={toggleScreen} onHand={toggleHand} onPeople={() => setShowPeople(!showPeople)}
        onReact={emoji => group.send({ type: 'reaction_burst', emoji })} onLeave={leaveCall} />
    </div>,
    document.body,
  );
};
