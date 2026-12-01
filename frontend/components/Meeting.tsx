import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hand, Maximize2, Mic, MicOff, Minimize2, MonitorUp, MonitorX, PhoneOff, SmilePlus, Users, Video, VideoOff, X,
} from 'lucide-react';
import { cn } from './UIComponents';
import { notify } from './Feedback';
import { iceServers } from '../services/groupService';
import type { CallParticipant, GroupLive, LiveEvent } from '../hooks/useGroupLive';

// Group video meetings. Each pair of participants is connected browser to browser (WebRTC); the
// server only relays the connection setup and keeps who's in the call. Every connection carries
// one audio and one video channel from the start, so turning the camera on, off, or swapping it
// for a shared screen only swaps what's sent, without setting the connection up again.

interface Peer {
  pc: RTCPeerConnection;
  stream: MediaStream;
  pending: RTCIceCandidateInit[];
}

const REACTIONS = ['👍', '👏', '😂', '❤️', '🎉', '🤔'];
const initials = (name: string) => name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?';

const videoSender = (pc: RTCPeerConnection) =>
  pc.getTransceivers().find(t => t.receiver.track?.kind === 'video')?.sender;
const audioSender = (pc: RTCPeerConnection) =>
  pc.getTransceivers().find(t => t.receiver.track?.kind === 'audio')?.sender;

const formatClock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
};

/** Which streams have someone talking right now (for the ring around their tile). */
const useSpeaking = (streams: Record<string, MediaStream | null>) => {
  const [speaking, setSpeaking] = useState<Set<string>>(new Set());
  const key = Object.entries(streams).map(([id, s]) => `${id}:${s?.getAudioTracks()[0]?.id ?? ''}`).join('|');
  useEffect(() => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const context = new AudioCtx();
    const meters = Object.entries(streams).flatMap(([id, stream]) => {
      const track = stream?.getAudioTracks()[0];
      if (!stream || !track) return [];
      try {
        const source = context.createMediaStreamSource(new MediaStream([track]));
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        return [{ id, analyser, data: new Uint8Array(analyser.fftSize) }];
      } catch { return []; }
    });
    const timer = window.setInterval(() => {
      const now = new Set<string>();
      for (const meter of meters) {
        meter.analyser.getByteTimeDomainData(meter.data);
        let sum = 0;
        for (const value of meter.data) sum += (value - 128) ** 2;
        if (Math.sqrt(sum / meter.data.length) > 6) now.add(meter.id);
      }
      setSpeaking(current => (current.size === now.size && [...now].every(id => current.has(id)) ? current : now));
    }, 250);
    return () => { window.clearInterval(timer); context.close().catch(() => {}); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return speaking;
};

const VideoView: React.FC<{ track: MediaStreamTrack | null; mirrored?: boolean; contain?: boolean }> = ({ track, mirrored, contain }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = track ? new MediaStream([track]) : null;
  }, [track]);
  return (
    <video ref={ref} autoPlay playsInline muted
      className={cn("h-full w-full", contain ? "object-contain" : "object-cover", mirrored && "-scale-x-100")} />
  );
};

const AudioOut: React.FC<{ stream: MediaStream }> = ({ stream }) => {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <audio ref={ref} autoPlay />;
};

interface TileProps {
  name: string;
  you?: boolean;
  track: MediaStreamTrack | null;
  showVideo: boolean;
  screen: boolean;
  mic: boolean;
  hand: boolean;
  speaking: boolean;
  reaction?: string;
  large?: boolean;
}

const Tile: React.FC<TileProps> = ({ name, you, track, showVideo, screen, mic, hand, speaking, reaction, large }) => (
  <div className={cn(
    "relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-[#1b1f24] transition-shadow",
    speaking && mic ? "ring-2 ring-primary-400" : "ring-1 ring-white/[.06]",
  )}>
    {showVideo && track ? (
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
  /** Opens straight into the call (Join from the banner) or shows the lobby first. */
  onClose: () => void;
}

export const MeetingRoom: React.FC<Props> = ({ groupName, live, onClose }) => {
  const [stage, setStage] = useState<'lobby' | 'joining' | 'in-call'>('lobby');
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [screen, setScreen] = useState(false);
  const [hand, setHand] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [, setVersion] = useState(0);
  const bump = useCallback(() => setVersion(v => v + 1), []);
  const [reactions, setReactions] = useState<Record<string, string>>({});

  const micTrack = useRef<MediaStreamTrack | null>(null);
  const camTrack = useRef<MediaStreamTrack | null>(null);
  const screenTrack = useRef<MediaStreamTrack | null>(null);
  const peers = useRef(new Map<string, Peer>());
  const ice = useRef<RTCIceServer[]>([]);
  const offerOnNextState = useRef(false);
  const liveRef = useRef(live);
  liveRef.current = live;

  const outgoingVideo = () => screenTrack.current ?? camTrack.current;

  // Camera and microphone ------------------------------------------------------------------
  const openCamera = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
    camTrack.current = stream.getVideoTracks()[0];
  };
  const openMic = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    micTrack.current = stream.getAudioTracks()[0];
  };

  // Ask for the devices when the lobby opens, so the preview shows.
  useEffect(() => {
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        notify('This browser can’t use a camera or microphone.', 'error');
        setMic(false); setCam(false); return;
      }
      try { await openMic(); } catch { setMic(false); }
      try { await openCamera(); } catch { setCam(false); }
      bump();
    })();
    return () => {
      [micTrack, camTrack, screenTrack].forEach(t => { t.current?.stop(); t.current = null; });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replaceVideoEverywhere = () => {
    const track = outgoingVideo();
    peers.current.forEach(peer => { videoSender(peer.pc)?.replaceTrack(track).catch(() => {}); });
    bump();
  };

  const toggleMic = async () => {
    let next = !mic;
    if (!micTrack.current) {
      try { await openMic(); } catch { notify('Allow the microphone in your browser to talk.', 'error'); return; }
      peers.current.forEach(peer => { audioSender(peer.pc)?.replaceTrack(micTrack.current).catch(() => {}); });
      next = true;
    }
    micTrack.current!.enabled = next;
    setMic(next);
    liveRef.current.send({ type: 'call_update', mic: next });
  };

  const toggleCam = async () => {
    if (cam) {
      camTrack.current?.stop();
      camTrack.current = null;
      setCam(false);
    } else {
      try { await openCamera(); } catch { notify('Allow the camera in your browser to turn it on.', 'error'); return; }
      setCam(true);
    }
    replaceVideoEverywhere();
    liveRef.current.send({ type: 'call_update', cam: !cam });
  };

  const stopScreen = useCallback(() => {
    screenTrack.current?.stop();
    screenTrack.current = null;
    setScreen(false);
    peers.current.forEach(peer => { videoSender(peer.pc)?.replaceTrack(camTrack.current).catch(() => {}); });
    liveRef.current.send({ type: 'call_update', screen: false });
    bump();
  }, [bump]);

  const toggleScreen = async () => {
    if (screen) { stopScreen(); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) { notify('Screen sharing works in a desktop browser.', 'info'); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0];
      track.onended = () => stopScreen();
      screenTrack.current = track;
      setScreen(true);
      replaceVideoEverywhere();
      liveRef.current.send({ type: 'call_update', screen: true });
    } catch { /* the student closed the picker */ }
  };

  const toggleHand = () => {
    setHand(!hand);
    live.send({ type: 'call_update', hand: !hand });
  };

  const sendReaction = (emoji: string) => {
    setShowReactions(false);
    live.send({ type: 'reaction_burst', emoji });
  };

  // Connections to the other participants ---------------------------------------------------
  const signal = (to: string, data: unknown) => liveRef.current.send({ type: 'signal', to, data });

  const closePeer = (id: string) => {
    const peer = peers.current.get(id);
    if (!peer) return;
    peer.pc.close();
    peers.current.delete(id);
    bump();
  };

  const createPeer = (remote: string) => {
    const pc = new RTCPeerConnection({ iceServers: ice.current });
    const peer: Peer = { pc, stream: new MediaStream(), pending: [] };
    pc.ontrack = event => {
      peer.stream.getTracks().filter(t => t.kind === event.track.kind).forEach(t => peer.stream.removeTrack(t));
      peer.stream.addTrack(event.track);
      peer.stream = new MediaStream(peer.stream.getTracks());
      bump();
    };
    pc.onicecandidate = event => { if (event.candidate) signal(remote, { candidate: event.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
      bump();
    };
    pc.onnegotiationneeded = null;
    peers.current.set(remote, peer);
    return peer;
  };

  const callPeer = async (remote: string) => {
    const peer = createPeer(remote);
    const audio = peer.pc.addTransceiver('audio', { direction: 'sendrecv' });
    const video = peer.pc.addTransceiver('video', { direction: 'sendrecv' });
    await audio.sender.replaceTrack(micTrack.current);
    await video.sender.replaceTrack(outgoingVideo());
    const offer = await peer.pc.createOffer();
    await peer.pc.setLocalDescription(offer);
    signal(remote, { sdp: peer.pc.localDescription });
  };

  const flush = async (peer: Peer) => {
    for (const candidate of peer.pending.splice(0)) {
      await peer.pc.addIceCandidate(candidate).catch(() => {});
    }
  };

  const onSignal = async (from: string, data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) => {
    if (data.sdp) {
      if (data.sdp.type === 'offer') {
        const peer = peers.current.get(from) ?? createPeer(from);
        await peer.pc.setRemoteDescription(data.sdp);
        for (const transceiver of peer.pc.getTransceivers()) {
          transceiver.direction = 'sendrecv';
          const kind = transceiver.receiver.track?.kind;
          await transceiver.sender.replaceTrack(kind === 'audio' ? micTrack.current : outgoingVideo()).catch(() => {});
        }
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        signal(from, { sdp: peer.pc.localDescription });
        await flush(peer);
      } else {
        const peer = peers.current.get(from);
        if (!peer) return;
        await peer.pc.setRemoteDescription(data.sdp);
        await flush(peer);
      }
    } else if (data.candidate) {
      const peer = peers.current.get(from);
      if (!peer) return;
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate).catch(() => {});
      else peer.pending.push(data.candidate);
    }
  };

  // Live events: call state, connection setup, people leaving, reactions.
  useEffect(() => live.subscribe((event: LiveEvent) => {
    if (event.type === 'signal' && stage === 'in-call') {
      onSignal(event.from as string, event.data as Parameters<typeof onSignal>[1]).catch(() => {});
    }
    if (event.type === 'call_left') closePeer(event.connection as string);
    if (event.type === 'call_full') { notify(`This meeting is full (${event.limit} people).`, 'error'); setStage('lobby'); }
    if (event.type === 'reaction_burst') {
      const id = event.connection as string;
      const value = `${event.emoji}:${Date.now()}`;
      setReactions(current => ({ ...current, [id]: value }));
      window.setTimeout(() => setReactions(current => (current[id] === value ? Object.fromEntries(Object.entries(current).filter(([k]) => k !== id)) : current)), 2600);
    }
  }), [live, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  // When the call state changes: newcomers call everyone who was there first, and connections
  // to people no longer in the call are closed.
  useEffect(() => {
    if (stage !== 'in-call') return;
    const me = live.connection;
    const ids = live.call.participants.map(p => p.connection);
    if (offerOnNextState.current && me && ids.includes(me)) {
      offerOnNextState.current = false;
      for (const id of ids.slice(0, ids.indexOf(me))) {
        if (!peers.current.has(id)) callPeer(id).catch(() => closePeer(id));
      }
    }
    for (const id of [...peers.current.keys()]) if (!ids.includes(id)) closePeer(id);
  }, [live.call, live.connection, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async () => {
    setStage('joining');
    try { ice.current = await iceServers(); } catch { ice.current = [{ urls: 'stun:stun.l.google.com:19302' }]; }
    offerOnNextState.current = true;
    setStage('in-call');
    if (!live.send({ type: 'call_join', mic: mic && Boolean(micTrack.current), cam: cam && Boolean(camTrack.current) })) {
      notify('Not connected to the group right now. Try again in a moment.', 'error');
      setStage('lobby');
    }
  };

  const leave = useCallback(() => {
    liveRef.current.send({ type: 'call_leave' });
    peers.current.forEach(peer => peer.pc.close());
    peers.current.clear();
    onClose();
  }, [onClose]);

  // Leaving the page (or the group) leaves the call.
  useEffect(() => () => {
    liveRef.current.send({ type: 'call_leave' });
    peers.current.forEach(peer => peer.pc.close());
    peers.current.clear();
  }, []);

  useEffect(() => {
    if (stage !== 'in-call') return;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Mute or unmute the outgoing microphone to match the button.
  useEffect(() => { if (micTrack.current) micTrack.current.enabled = mic; }, [mic]);

  const others = live.call.participants.filter(p => p.connection !== live.connection);
  const meInCall = live.call.participants.find(p => p.connection === live.connection);
  const streams = useMemo(() => {
    const map: Record<string, MediaStream | null> = { me: micTrack.current ? new MediaStream([micTrack.current]) : null };
    others.forEach(p => { map[p.connection] = peers.current.get(p.connection)?.stream ?? null; });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [others.map(p => p.connection).join(','), peers.current.size, micTrack.current]);
  const speaking = useSpeaking(streams);

  const remoteVideo = (p: CallParticipant) => peers.current.get(p.connection)?.stream.getVideoTracks()[0] ?? null;
  const myTile = (large = false) => (
    <Tile key="me" name={meInCall?.name ?? 'You'} you track={outgoingVideo()} showVideo={cam || screen} screen={screen}
      mic={mic} hand={hand} speaking={speaking.has('me')} reaction={live.connection ? reactions[live.connection] : undefined} large={large} />
  );
  const otherTile = (p: CallParticipant, large = false) => (
    <Tile key={p.connection} name={p.name} track={remoteVideo(p)} showVideo={p.cam || p.screen} screen={p.screen}
      mic={p.mic} hand={p.hand} speaking={speaking.has(p.connection)} reaction={reactions[p.connection]} large={large} />
  );

  // Lobby ------------------------------------------------------------------------------------
  if (stage !== 'in-call') {
    const inCall = live.call.participants.length;
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-label="Join meeting">
        <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-[#111418] text-white shadow-2xl ring-1 ring-white/[.08]">
          <div className="flex items-center justify-between border-b border-white/[.07] px-5 py-3">
            <p className="text-[15px] font-semibold">{groupName} meeting</p>
            <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md text-white/60 hover:bg-white/[.08] hover:text-white" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-5 p-5 md:grid-cols-[1fr_15rem]">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-[#1b1f24]">
              {cam && camTrack.current ? <VideoView track={camTrack.current} mirrored /> : (
                <div className="flex h-full items-center justify-center text-sm text-white/50">Camera is off</div>
              )}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
                <RoundButton on={mic} onClick={toggleMic} label={mic ? 'Mute' : 'Unmute'} icon={mic ? Mic : MicOff} />
                <RoundButton on={cam} onClick={toggleCam} label={cam ? 'Turn camera off' : 'Turn camera on'} icon={cam ? Video : VideoOff} />
              </div>
            </div>
            <div className="flex flex-col justify-center gap-3">
              <p className="text-lg font-semibold">Ready to join?</p>
              <p className="text-[13px] text-white/60">
                {inCall === 0 ? 'No one is here yet. You’ll start the meeting and the group will see a Join button.'
                  : `${live.call.participants.map(p => p.name.split(' ')[0]).slice(0, 3).join(', ')}${inCall > 3 ? ` and ${inCall - 3} more` : ''} ${inCall === 1 ? 'is' : 'are'} in the meeting.`}
              </p>
              <button onClick={join} disabled={stage === 'joining' || !live.connected}
                className="h-10 rounded-full bg-primary-600 text-sm font-medium text-white hover:bg-primary-500 disabled:opacity-50">
                {stage === 'joining' ? 'Joining…' : !live.connected ? 'Connecting…' : inCall ? 'Join now' : 'Start meeting'}
              </button>
              <p className="text-[11px] text-white/40">Works best with up to 8 people. Use headphones to avoid echo.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // In the call --------------------------------------------------------------------------------
  const presenter = screen ? 'me' : others.find(p => p.screen)?.connection ?? null;
  const audioOut = others.map(p => {
    const stream = peers.current.get(p.connection)?.stream;
    return stream && stream.getAudioTracks().length ? <AudioOut key={p.connection} stream={stream} /> : null;
  });

  if (minimized) {
    const focus = others.find(p => speaking.has(p.connection)) ?? others[0];
    return (
      <div className="fixed bottom-4 right-4 z-[60] w-72 overflow-hidden rounded-xl bg-[#111418] text-white shadow-2xl ring-1 ring-white/[.1]">
        {audioOut}
        <div className="aspect-video">{focus ? otherTile(focus) : myTile()}</div>
        <div className="flex items-center justify-between px-2 py-2">
          <span className="truncate pl-1 text-xs text-white/70">{formatClock(elapsed)} · {live.call.participants.length} in call</span>
          <div className="flex gap-1">
            <SmallButton onClick={toggleMic} label={mic ? 'Mute' : 'Unmute'} icon={mic ? Mic : MicOff} danger={!mic} />
            <SmallButton onClick={() => setMinimized(false)} label="Open meeting" icon={Maximize2} />
            <SmallButton onClick={leave} label="Leave meeting" icon={PhoneOff} danger />
          </div>
        </div>
      </div>
    );
  }

  const count = others.length + 1;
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
        <div className="min-h-0 flex-1">
          {presenter ? (
            <div className="flex h-full flex-col gap-3 lg:flex-row">
              <div className="min-h-0 flex-1 [&>div]:h-full">
                {presenter === 'me' ? myTile(true) : otherTile(others.find(p => p.connection === presenter)!, true)}
              </div>
              <div className="flex shrink-0 gap-3 overflow-auto lg:w-56 lg:flex-col [&>div]:aspect-video [&>div]:w-48 lg:[&>div]:w-full">
                {presenter !== 'me' && myTile()}
                {others.filter(p => p.connection !== presenter).map(p => otherTile(p))}
              </div>
            </div>
          ) : (
            <div className={cn("grid h-full auto-rows-fr gap-3", cols)}>
              {myTile(count === 1)}
              {others.map(p => otherTile(p, count <= 2))}
            </div>
          )}
          {others.length === 0 && (
            <p className="pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 rounded-full bg-white/[.08] px-3 py-1 text-xs text-white/70">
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
              {live.call.participants.map(p => (
                <li key={p.connection} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[.08] text-[11px]">{initials(p.name)}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{p.name}{p.connection === live.connection ? ' (you)' : ''}</span>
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
        <button onClick={leave} className="flex h-12 items-center gap-2 rounded-full bg-red-600 px-5 text-sm font-medium text-white hover:bg-red-500" aria-label="Leave meeting">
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
