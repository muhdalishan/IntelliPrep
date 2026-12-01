import React, { useCallback, useEffect, useRef, useState } from 'react';
import Daily, { DailyCall, DailyParticipant, DailyTrackState } from '@daily-co/daily-js';
import {
  Hand, Loader2, Maximize2, Mic, MicOff, Minimize2, MonitorUp, MonitorX, PhoneOff, SmilePlus, Users, Video, VideoOff, X,
} from 'lucide-react';
import { cn } from './UIComponents';
import { notify } from './Feedback';
import { meetingPass, meetingStatus } from '../services/groupService';
import { ApiError } from '../services/apiClient';
import type { CallParticipant, GroupLive, LiveEvent } from '../hooks/useGroupLive';

// Group video meetings. Audio and video run on Daily (daily.co): it connects everyone through its
// own servers, so calls work on any network and stay smooth with more people. The group's live
// connection keeps who's in the call (for the Join banner and the people list), raised hands and
// reactions. Each person joins the group's private room with a short-lived pass from our server;
// their Daily id is their live connection id, so the two line up.

const REACTIONS = ['👍', '👏', '😂', '❤️', '🎉', '🤔'];
const initials = (name: string) => name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?';

const formatClock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
};

/** A track that's on and can be shown or heard. */
const live = (t?: DailyTrackState) => (t && t.state === 'playable' ? t.persistentTrack ?? t.track ?? null : null);
/** Whether the person has this turned on (it may still be loading). */
const isOn = (t?: DailyTrackState) => Boolean(t && t.state !== 'off' && t.state !== 'blocked');

const VideoView: React.FC<{ track: MediaStreamTrack; mirrored?: boolean; contain?: boolean }> = ({ track, mirrored, contain }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => { /* starts as soon as the browser allows */ });
  }, [track]);
  return (
    <video ref={ref} autoPlay playsInline muted
      className={cn("h-full w-full", contain ? "object-contain" : "object-cover", mirrored && "-scale-x-100")} />
  );
};

/** Plays one person's voice. Daily hands tracks to the app; the app plays them. */
const AudioOut: React.FC<{ track: MediaStreamTrack }> = ({ track }) => {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => { /* the Join click allows sound; this only fails if the tab never had one */ });
  }, [track]);
  return <audio ref={ref} autoPlay />;
};

interface TileProps {
  name: string;
  you?: boolean;
  track: MediaStreamTrack | null;
  screen: boolean;
  mic: boolean;
  hand: boolean;
  speaking: boolean;
  weak?: boolean;
  reaction?: string;
  large?: boolean;
}

const Tile: React.FC<TileProps> = ({ name, you, track, screen, mic, hand, speaking, weak, reaction, large }) => (
  <div className={cn(
    "relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-[#1b1f24] transition-shadow",
    speaking && mic ? "ring-2 ring-primary-400" : "ring-1 ring-white/[.06]",
  )}>
    {track ? (
      <VideoView track={track} mirrored={you && !screen} contain={screen} />
    ) : (
      <span className={cn("flex items-center justify-center rounded-full bg-white/[.08] font-medium text-white/90", large ? "h-24 w-24 text-3xl" : "h-14 w-14 text-lg")}>
        {initials(name)}
      </span>
    )}
    <div className="absolute bottom-2 left-2 flex max-w-[80%] items-center gap-1.5 rounded-md bg-black/55 px-2 py-1 text-xs text-white backdrop-blur-sm">
      {!mic && <MicOff className="h-3 w-3 shrink-0 text-red-300" aria-label="Muted" />}
      {screen && <MonitorUp className="h-3 w-3 shrink-0" aria-label="Sharing screen" />}
      <span className="truncate">{you ? `${name} (you)` : name}</span>
    </div>
    {weak && (
      <span className="absolute right-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] text-amber-200" title="Their connection is weak; video may freeze">
        Weak connection
      </span>
    )}
    {hand && (
      <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-medium text-amber-950">
        <Hand className="h-3 w-3" /> Hand raised
      </span>
    )}
    {reaction && <span key={reaction} className="ip-float-up pointer-events-none absolute bottom-10 right-4 text-4xl">{reaction.split(':')[0]}</span>}
  </div>
);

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
  const [showReactions, setShowReactions] = useState(false);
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

  const sendReaction = (emoji: string) => {
    setShowReactions(false);
    group.send({ type: 'reaction_burst', emoji });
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
  const byConnection = new Map<string, CallParticipant>(group.call.participants.map(p => [p.connection, p]));
  const myPreview = local ? live(local.tracks.video) : null;

  const myTile = (large = false) => {
    const sharing = local ? live(local.tracks.screenVideo) : null;
    return (
      <Tile key="me" name={byConnection.get(group.connection ?? '')?.name ?? local?.user_name ?? 'You'} you
        track={sharing ?? (cam ? myPreview : null)} screen={Boolean(sharing)}
        mic={mic} hand={hand} speaking={speaker === local?.session_id}
        reaction={group.connection ? reactions[group.connection] : undefined} large={large} />
    );
  };
  const otherTile = (p: DailyParticipant, large = false) => {
    const info = byConnection.get(p.user_id);
    const sharing = live(p.tracks.screenVideo);
    return (
      <Tile key={p.session_id} name={info?.name ?? p.user_name ?? 'Guest'}
        track={sharing ?? live(p.tracks.video)} screen={Boolean(sharing)}
        mic={isOn(p.tracks.audio)} hand={Boolean(info?.hand)} speaking={speaker === p.session_id}
        weak={p.networkQualityState === 'bad'}
        reaction={reactions[p.user_id]} large={large} />
    );
  };

  // Lobby ------------------------------------------------------------------------------------
  if (stage !== 'in-call') {
    const inCall = group.call.participants.length;
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-label="Join meeting">
        <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-[#111418] text-white shadow-2xl ring-1 ring-white/[.08]">
          <div className="flex items-center justify-between border-b border-white/[.07] px-5 py-3">
            <p className="text-[15px] font-semibold">{groupName} meeting</p>
            <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md text-white/60 hover:bg-white/[.08] hover:text-white" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-5 p-5 md:grid-cols-[1fr_15rem]">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-[#1b1f24]">
              {cam && myPreview ? <VideoView track={myPreview} mirrored /> : (
                <div className="flex h-full items-center justify-center px-6 text-center text-sm text-white/50">
                  {available === false ? 'Camera preview appears once meetings are set up'
                    : devicesWaiting ? 'Allow the camera and microphone in your browser (the icon in the address bar), then reopen the meeting.'
                    : cam ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Camera is off'}
                </div>
              )}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
                <RoundButton on={mic} onClick={toggleMic} label={mic ? 'Mute' : 'Unmute'} icon={mic ? Mic : MicOff} />
                <RoundButton on={cam} onClick={toggleCam} label={cam ? 'Turn camera off' : 'Turn camera on'} icon={cam ? Video : VideoOff} />
              </div>
            </div>
            <div className="flex flex-col justify-center gap-3">
              {available === false ? (
                <>
                  <p className="text-lg font-semibold">Meetings aren’t set up yet</p>
                  <p className="text-[13px] text-white/60">Video meetings need the server’s Daily key. Ask whoever runs this app to add it (see SETUP.md).</p>
                </>
              ) : (
                <>
                  <p className="text-lg font-semibold">Ready to join?</p>
                  <p className="text-[13px] text-white/60">
                    {inCall === 0 ? 'No one is here yet. You’ll start the meeting and the group will see a Join button.'
                      : `${group.call.participants.map(p => p.name.split(' ')[0]).slice(0, 3).join(', ')}${inCall > 3 ? ` and ${inCall - 3} more` : ''} ${inCall === 1 ? 'is' : 'are'} in the meeting.`}
                  </p>
                  <button onClick={join} disabled={stage === 'joining' || !group.connected || available === null}
                    className="h-10 rounded-full bg-primary-600 text-sm font-medium text-white hover:bg-primary-500 disabled:opacity-50">
                    {stage === 'joining' ? 'Joining…' : !group.connected ? 'Connecting…' : inCall ? 'Join now' : 'Start meeting'}
                  </button>
                  <p className="text-[11px] text-white/40">Up to 12 people. Use headphones to avoid echo.</p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // In the call --------------------------------------------------------------------------------
  const presenterId = local && live(local.tracks.screenVideo) ? 'me' : remotes.find(p => live(p.tracks.screenVideo))?.session_id ?? null;
  const audioOut = remotes.map(p => {
    const track = live(p.tracks.audio);
    return track ? <AudioOut key={p.session_id} track={track} /> : null;
  });

  if (minimized) {
    const focus = remotes.find(p => p.session_id === speaker) ?? remotes[0];
    return (
      <div className="fixed bottom-4 right-4 z-[60] w-72 overflow-hidden rounded-xl bg-[#111418] text-white shadow-2xl ring-1 ring-white/[.1]">
        {audioOut}
        <div className="aspect-video">{focus ? otherTile(focus) : myTile()}</div>
        <div className="flex items-center justify-between px-2 py-2">
          <span className="truncate pl-1 text-xs text-white/70">{formatClock(elapsed)} · {remotes.length + 1} in call</span>
          <div className="flex gap-1">
            <SmallButton onClick={toggleMic} label={mic ? 'Mute' : 'Unmute'} icon={mic ? Mic : MicOff} danger={!mic} />
            <SmallButton onClick={() => setMinimized(false)} label="Open meeting" icon={Maximize2} />
            <SmallButton onClick={leaveCall} label="Leave meeting" icon={PhoneOff} danger />
          </div>
        </div>
      </div>
    );
  }

  const count = remotes.length + 1;
  const cols = count <= 1 ? 'grid-cols-1' : count <= 4 ? 'grid-cols-1 sm:grid-cols-2' : count <= 9 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-3 lg:grid-cols-4';

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#0b0d10] text-white" role="dialog" aria-label={`${groupName} meeting`}>
      {audioOut}
      <div className="flex h-12 shrink-0 items-center justify-between px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="truncate text-[14px] font-medium">{groupName}</span>
          <span className="font-mono text-xs tabular-nums text-white/50">{formatClock(elapsed)}</span>
        </div>
        <button onClick={() => setMinimized(true)} className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-white/70 hover:bg-white/[.08] hover:text-white" title="Keep the meeting in a small window and go back to the chat">
          <Minimize2 className="h-4 w-4" /> <span className="hidden sm:inline">Back to chat</span>
        </button>
      </div>

      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        <div className="relative min-h-0 flex-1">
          {presenterId ? (
            <div className="flex h-full flex-col gap-3 lg:flex-row">
              <div className="min-h-0 flex-1 [&>div]:h-full">
                {presenterId === 'me' ? myTile(true) : otherTile(remotes.find(p => p.session_id === presenterId)!, true)}
              </div>
              <div className="flex shrink-0 gap-3 overflow-auto lg:w-56 lg:flex-col [&>div]:aspect-video [&>div]:w-48 lg:[&>div]:w-full">
                {presenterId !== 'me' && myTile()}
                {remotes.filter(p => p.session_id !== presenterId).map(p => otherTile(p))}
              </div>
            </div>
          ) : (
            <div className={cn("grid h-full auto-rows-fr gap-3", cols)}>
              {myTile(count === 1)}
              {remotes.map(p => otherTile(p, count <= 2))}
            </div>
          )}
          {remotes.length === 0 && (
            <p className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-white/[.08] px-3 py-1 text-xs text-white/70">
              Waiting for others to join. The group sees a Join button in the chat.
            </p>
          )}
        </div>

        {showPeople && (
          <aside className="hidden w-72 shrink-0 flex-col rounded-xl bg-[#14181d] ring-1 ring-white/[.06] md:flex">
            <div className="flex items-center justify-between px-4 py-3">
              <p className="text-[13px] font-medium">People ({count})</p>
              <button onClick={() => setShowPeople(false)} className="text-white/50 hover:text-white" aria-label="Close people"><X className="h-4 w-4" /></button>
            </div>
            <ul className="space-y-1 px-2 pb-3">
              {group.call.participants.map(p => (
                <li key={p.connection} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[.08] text-[11px]">{initials(p.name)}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{p.name}{p.connection === group.connection ? ' (you)' : ''}</span>
                  {p.hand && <Hand className="h-3.5 w-3.5 text-amber-300" aria-label="Hand raised" />}
                  {p.mic ? <Mic className="h-3.5 w-3.5 text-white/50" /> : <MicOff className="h-3.5 w-3.5 text-red-300" />}
                  {p.cam ? <Video className="h-3.5 w-3.5 text-white/50" /> : <VideoOff className="h-3.5 w-3.5 text-white/40" />}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      <div className="relative flex shrink-0 items-center justify-center gap-2 pb-5 pt-1 sm:gap-3">
        <RoundButton on={mic} onClick={toggleMic} label={mic ? 'Mute' : 'Unmute'} icon={mic ? Mic : MicOff} />
        <RoundButton on={cam} onClick={toggleCam} label={cam ? 'Turn camera off' : 'Turn camera on'} icon={cam ? Video : VideoOff} />
        <RoundButton on={!screen} active={screen} onClick={toggleScreen} label={screen ? 'Stop sharing' : 'Share screen'} icon={screen ? MonitorX : MonitorUp} className="hidden sm:flex" />
        <RoundButton on active={hand} onClick={toggleHand} label={hand ? 'Lower hand' : 'Raise hand'} icon={Hand} />
        <div className="relative">
          <RoundButton on active={showReactions} onClick={() => setShowReactions(!showReactions)} label="Send a reaction" icon={SmilePlus} />
          {showReactions && (
            <div className="absolute bottom-14 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-[#1b1f24] p-1.5 shadow-xl ring-1 ring-white/[.08]">
              {REACTIONS.map(emoji => (
                <button key={emoji} onClick={() => sendReaction(emoji)} className="flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-white/[.1]" aria-label={`React ${emoji}`}>{emoji}</button>
              ))}
            </div>
          )}
        </div>
        <RoundButton on active={showPeople} onClick={() => setShowPeople(!showPeople)} label="People" icon={Users} className="hidden md:flex" />
        <button onClick={leaveCall} className="flex h-12 items-center gap-2 rounded-full bg-red-600 px-5 text-sm font-medium text-white hover:bg-red-500" aria-label="Leave meeting">
          <PhoneOff className="h-5 w-5" /> <span className="hidden sm:inline">Leave</span>
        </button>
      </div>
    </div>
  );
};

const RoundButton: React.FC<{ on: boolean; active?: boolean; onClick: () => void; label: string; icon: React.ElementType; className?: string }> = ({ on, active, onClick, label, icon: Icon, className }) => (
  <button onClick={onClick} title={label} aria-label={label} aria-pressed={active}
    className={cn(
      "flex h-12 w-12 items-center justify-center rounded-full transition-colors",
      !on ? "bg-red-600 text-white hover:bg-red-500" : active ? "bg-primary-500 text-white hover:bg-primary-400" : "bg-white/[.1] text-white hover:bg-white/[.16]",
      className,
    )}>
    <Icon className="h-5 w-5" />
  </button>
);

const SmallButton: React.FC<{ onClick: () => void; label: string; icon: React.ElementType; danger?: boolean }> = ({ onClick, label, icon: Icon, danger }) => (
  <button onClick={onClick} title={label} aria-label={label}
    className={cn("flex h-8 w-8 items-center justify-center rounded-full", danger ? "bg-red-600 hover:bg-red-500" : "bg-white/[.1] hover:bg-white/[.16]")}>
    <Icon className="h-4 w-4" />
  </button>
);
