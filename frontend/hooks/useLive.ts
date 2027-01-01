import { useCallback, useEffect, useRef, useState } from 'react';
import { createConversation, LiveEvent, Moment, QUIET } from '../components/nova/conversation';
import { ring } from '../components/nova/ring';
import { pageTitle } from '../components/nova/pointing';
import { ApiError } from '../services/apiClient';
import { endLive, openLive, reportLiveUsage, searchLiveNotes } from '../services/liveService';
import { reportError } from '../services/monitoring';
import { usePointing } from './usePointing';

// A spoken talk with Ollie: the microphone and Ollie's voice run straight between this browser and
// OpenAI, and our server counts the cost. Whatever ends it, the microphone is let go.

/** ended: it is over and `message` says why. failed: it went wrong and can be tried again. */
export type LivePhase = 'off' | 'connecting' | 'live' | 'ended' | 'failed';

const HEARTBEAT_MS = 20_000;
const NOBODY_SPOKE_MS = 90_000;
const CONNECT_MS = 25_000;
const RECONNECT_MS = 6_000;
/** How long to wait for the server to say why the call dropped. */
const WHY_MS = 4_000;
const SEARCH_MS = 12_000;
/** Heartbeats missed in a row before the call stops: without them nobody is counting the cost. */
const MISSED = 3;

const NO_CONNECTION = 'Ollie couldn’t connect. Check your internet and try again.';
const LOST = 'The connection was lost. Check your internet and try again.';

const supported = () => typeof RTCPeerConnection !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

class MicError extends Error {}

const openMic = async (): Promise<MediaStream> => {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    throw new MicError(name === 'NotAllowedError' ? 'The microphone is blocked. Allow it from the icon in the address bar, then try again.'
      : name === 'NotFoundError' ? 'No microphone was found. Plug one in, then try again.'
        : 'The microphone couldn’t start. Another app may be using it.');
  }
};

const explain = (error: unknown) => {
  if (error instanceof MicError || error instanceof ApiError) return error.message;
  reportError(error);
  return NO_CONNECTION;
};

interface Options {
  assistantName: string;
  subjectId: string | null;
  /** Everything Ollie said, once the talk is over. */
  onSpoken: (answers: string[]) => void;
}

export const useLive = (options: Options) => {
  const [phase, setPhase] = useState<LivePhase>('off');
  const [message, setMessage] = useState('');
  const [moment, setMoment] = useState<Moment>(QUIET);
  const [startedAt, setStartedAt] = useState(0);
  const latest = useRef(options);
  latest.current = options;
  const { outline, begin, finish } = usePointing(phase === 'live');
  /** Lets go of everything the open call holds. */
  const hangUp = useRef<(() => void) | null>(null);

  const stop = useCallback((next: LivePhase = 'off', why = '') => {
    const release = hangUp.current;
    hangUp.current = null;
    release?.();
    setPhase(next);
    setMessage(why);
    setMoment(QUIET);
  }, []);

  const start = useCallback(async () => {
    if (hangUp.current) return;
    if (!supported()) { stop('failed', 'This browser can’t do live talks. Chat works here as usual.'); return; }

    let over = false;
    let session = '';
    let stream: MediaStream | undefined;
    const timers: number[] = [];
    const answers: string[] = [];
    const peer = new RTCPeerConnection();
    const channel = peer.createDataChannel('oai-events');
    const voice = new Audio();
    voice.autoplay = true;
    /** Usage the server hasn't got yet; sent again with the next heartbeat. */
    const unsent: { id: string | null; usage: unknown }[] = [];
    let missed = 0;
    let lastSpoke = Date.now();
    let busy = false;

    /** A refusal (no budget left, paused): trying again wouldn't help. */
    const refused = (error: unknown): error is ApiError => error instanceof ApiError && error.status >= 400 && error.status < 500;
    const fail = (why: string) => { if (!over) stop('failed', why); };
    const end = (why: string) => { if (!over) stop('ended', why); };

    const report = async (id: string | null, usage: unknown) => {
      try {
        const budget = await reportLiveUsage(session, id, usage);
        missed = 0;
        if (budget.end) end(budget.reason ?? 'That’s all the live time for today. Chat still works.');
      } catch (error) {
        if (usage) unsent.push({ id, usage });
        if (over) return;
        if (refused(error)) end(error.message);
        else if (++missed >= MISSED) fail(LOST);
      }
    };

    /** The line is gone. The server may have ended the call itself, so it is asked for its reason first. */
    let asking = false;
    const dropped = () => {
      if (over || asking) return;
      asking = true;
      stream?.getTracks().forEach(track => track.stop());
      if (!session) { fail(LOST); return; }
      timers.push(window.setTimeout(() => fail(LOST), WHY_MS));
      void report(null, null).then(() => fail(LOST));
    };

    const talk = createConversation({
      send: event => { if (channel.readyState === 'open') channel.send(JSON.stringify(event)); },
      onSpeech: begin,
      pointed: finish,
      search: async query => {
        try {
          const late = new Promise<never>((_, reject) => { timers.push(window.setTimeout(() => reject(new Error('Live: searching the notes took too long')), SEARCH_MS)); });
          return JSON.stringify(await Promise.race([searchLiveNotes(session, query), late]));
        } catch (error) {
          reportError(error);
          return JSON.stringify({ error: 'The notes can’t be searched right now' });
        }
      },
      onUsage: (id, usage) => { void report(id, usage); },
      onAnswer: text => answers.push(text),
      onProblem: problem => reportError(new Error(`Live: ${problem}`)),
      onChange: next => {
        lastSpoke = Date.now();
        busy = next.heard || next.mode !== 'listening';
        if (!over) setMoment(next);
      },
    });
    hangUp.current = () => {
      over = true;
      timers.forEach(window.clearTimeout);
      talk.close();
      stream?.getTracks().forEach(track => track.stop());
      channel.close();
      peer.close();
      voice.srcObject = null;
      if (session) {
        unsent.splice(0).forEach(({ id, usage }) => { void report(id, usage); });
        endLive(session);
      }
      if (answers.length) latest.current.onSpoken(answers);
    };

    setPhase('connecting');
    setMessage('');
    setMoment(QUIET);
    try {
      stream = await openMic();
      // Ended while the browser was still asking for the microphone.
      if (over) { stream.getTracks().forEach(track => track.stop()); return; }
      const [track] = stream.getAudioTracks();
      track.onended = () => fail('The microphone was disconnected. Plug it in, then try again.');
      peer.addTrack(track, stream);
      peer.ontrack = e => { voice.srcObject = e.streams[0] ?? new MediaStream([e.track]); };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed') dropped();
        // A short drop often mends itself.
        if (peer.connectionState === 'disconnected') timers.push(window.setTimeout(() => { if (peer.connectionState !== 'connected') dropped(); }, RECONNECT_MS));
      };
      channel.onclose = dropped;
      channel.onmessage = e => talk.receive(JSON.parse(e.data) as LiveEvent);
      const opened = new Promise<void>(resolve => { channel.onopen = () => resolve(); });
      const slow = window.setTimeout(() => fail(NO_CONNECTION), CONNECT_MS);
      timers.push(slow);

      await peer.setLocalDescription(await peer.createOffer());
      if (over) return;
      const { assistantName, subjectId } = latest.current;
      const call = await openLive({ sdp: peer.localDescription?.sdp ?? '', assistant_name: assistantName, subject_id: subjectId, page_title: pageTitle() || null });
      if (over) { endLive(call.id); return; }
      session = call.id;
      await peer.setRemoteDescription({ type: 'answer', sdp: call.sdp });
      await opened;
      if (over) return;
      window.clearTimeout(slow);

      const began = Date.now();
      lastSpoke = began;
      setStartedAt(began);
      setPhase('live');
      timers.push(
        window.setInterval(() => {
          const late = unsent.splice(0);
          if (late.length) late.forEach(({ id, usage }) => { void report(id, usage); }); else void report(null, null);
        }, HEARTBEAT_MS),
        window.setInterval(() => {
          const now = Date.now();
          if (now - began >= call.max_seconds * 1000) end(`Live talks last up to ${Math.round(call.max_seconds / 60)} min. Start another to carry on.`);
          else if (!busy && now - lastSpoke >= NOBODY_SPOKE_MS) end('Nobody spoke for a while, so live ended.');
        }, 1000),
      );
    } catch (error) {
      if (refused(error)) end(error.message); else if (!over) fail(explain(error));
    }
  }, [begin, finish, stop]);

  useEffect(() => (phase === 'connecting' ? ring() : undefined), [phase]);

  // Closing the page, signing out or going where Ollie isn't shown.
  useEffect(() => {
    const leave = () => stop();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, [stop]);

  return { phase, message, moment, startedAt, outline, start, stop };
};

export type Live = ReturnType<typeof useLive>;
