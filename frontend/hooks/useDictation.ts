import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../services/apiClient';

// The mic in Ollie's message box: records, has the server write it out (it handles accents and
// Urdu mixed with English), and hands the text back. Nothing is heard until the mic is tapped.

/** starting: waiting for the microphone. writing: the recording is being turned into text. */
export type DictationState = 'off' | 'starting' | 'listening' | 'writing';

const QUIET_MS = 2500; // a pause this long means they've finished
const NOTHING_SAID_MS = 10_000;
const LONGEST_MS = 120_000;
const LOUD = 6; // average distance from silence, out of 128
const NOTHING_HEARD = 'Nothing was heard. Check your microphone and try again.';

const supported = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

const pickType = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  .find(type => MediaRecorder.isTypeSupported(type)) ?? '';

const writeOut = async (audio: Blob): Promise<string> => {
  const type = audio.type.split(';')[0] || 'audio/webm';
  const ending = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('audio', new File([audio], `speech.${ending}`, { type }));
  const { text } = await apiFetch<{ text: string }>('/voice/transcribe', { method: 'POST', body: form });
  return text.trim();
};

export const useDictation = (onText: (text: string) => void, onError: (message: string) => void) => {
  const [state, setState] = useState<DictationState>('off');
  /** How loud the microphone is right now, 0 to 1. */
  const [level, setLevel] = useState(0);
  const latest = useRef({ onText, onError });
  latest.current = { onText, onError };
  // Each recording gets a number; cancelling moves on, so anything still arriving is ignored.
  const round = useRef(0);
  const stopRecording = useRef<(() => void) | null>(null);

  const cancel = useCallback(() => {
    round.current += 1;
    stopRecording.current?.();
    setState('off');
  }, []);

  /** Stops listening and sends what was said. */
  const finish = useCallback(() => stopRecording.current?.(), []);

  const start = useCallback(async () => {
    if (!supported()) { latest.current.onError('This browser can’t record. You can type instead.'); return; }
    const mine = ++round.current;
    const current = () => round.current === mine;
    setState('starting');
    let media: MediaStream | undefined;
    let context: AudioContext | undefined;
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      media = mic;
      if (!current()) { mic.getTracks().forEach(track => track.stop()); return; }
      const type = pickType();
      const recorder = new MediaRecorder(mic, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };

      const sound = new AudioContext();
      context = sound;
      const analyser = sound.createAnalyser();
      analyser.fftSize = 1024;
      sound.createMediaStreamSource(mic).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const began = Date.now();
      let lastLoud = 0;
      const meter = window.setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        const loudness = Math.sqrt(samples.reduce((sum, v) => sum + (v - 128) ** 2, 0) / samples.length);
        setLevel(Math.min(1, loudness / 40));
        const now = Date.now();
        if (loudness > LOUD) lastLoud = now;
        if (now - began > LONGEST_MS || (lastLoud ? now - lastLoud > QUIET_MS : now - began > NOTHING_SAID_MS)) stop();
      }, 100);
      const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      stopRecording.current = stop;

      recorder.onstop = async () => {
        window.clearInterval(meter);
        mic.getTracks().forEach(track => track.stop());
        sound.close().catch(() => {});
        if (stopRecording.current === stop) stopRecording.current = null;
        if (!current()) return;
        setLevel(0);
        // Silence isn't sent: the AI tends to make words up from it.
        if (!lastLoud) { setState('off'); latest.current.onError(NOTHING_HEARD); return; }
        setState('writing');
        try {
          const text = await writeOut(new Blob(chunks, { type: recorder.mimeType || type }));
          if (!current()) return;
          setState('off');
          if (text) latest.current.onText(text); else latest.current.onError(NOTHING_HEARD);
        } catch (error) {
          if (!current()) return;
          setState('off');
          latest.current.onError(error instanceof Error ? error.message : 'That couldn’t be written out. Try again or type.');
        }
      };
      recorder.start(250);
      setState('listening');
    } catch (error) {
      media?.getTracks().forEach(track => track.stop());
      context?.close().catch(() => {});
      if (!current()) return;
      setState('off');
      const name = error instanceof DOMException ? error.name : '';
      latest.current.onError(name === 'NotAllowedError' ? 'The microphone is blocked. Allow it from the icon in the address bar, then try again.'
        : name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone couldn’t start. Another app may be using it.');
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  return { state, level, start, finish, cancel };
};
