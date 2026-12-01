import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, API_URL, DEV_STUDENT_KEY } from '../services/apiClient';
import { accessToken } from '../services/authService';

// Nova's voice.
// - The wake word ("Hey Nova") is heard by the browser's own speech recognition (Chrome, Edge,
//   Safari): free, and nothing is sent anywhere until the wake word is heard.
// - Commands (after the wake word, or after tapping the mic) are recorded and transcribed on the
//   server by OpenAI when it's set up: works in every browser and with Urdu-English mixing. If the
//   server can't, the browser's recognition is used instead.
// - Replies are spoken in OpenAI's natural voice, falling back to the browser's voice.

export type VoiceState = 'off' | 'waiting' | 'listening' | 'speaking';

const SpeechRecognitionImpl: any =
  typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

const recordingSupported = () =>
  typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

/** Wake-word listening needs the browser's recognition. */
export const speechSupported = Boolean(SpeechRecognitionImpl);
/** Talking to Nova at all: the browser's recognition, or recording for the server. */
export const talkSupported = () => speechSupported || recordingSupported();

// Whether the server can transcribe and speak (checked once per visit).
let serverVoice: Promise<boolean> | null = null;
const serverVoiceReady = () => {
  serverVoice ??= apiFetch<{ enabled: boolean }>('/voice/status').then(r => r.enabled).catch(() => false);
  return serverVoice;
};

const SILENCE_MS = 1300; // stop after this long quiet, once they've started talking
const NO_SPEECH_MS = 7000; // give up if nothing is said
const MAX_COMMAND_MS = 20000;

const pickType = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  .find(t => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ?? '';

/** Sends a recording to the server and returns what was said. */
const transcribe = async (audio: Blob): Promise<string> => {
  const form = new FormData();
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', new File([audio], `speech.${ext}`, { type: audio.type.split(';')[0] || 'audio/webm' }));
  const { text } = await apiFetch<{ text: string }>('/voice/transcribe', { method: 'POST', body: form });
  return text;
};

/** The reply as natural speech (MP3), from the server. */
const fetchSpeech = async (text: string): Promise<Blob> => {
  const token = await accessToken();
  const dev = localStorage.getItem(DEV_STUDENT_KEY);
  const response = await fetch(`${API_URL}/voice/speak`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(dev ? { 'X-Dev-User': dev } : {}),
    },
    body: JSON.stringify({ text: text.slice(0, 2000) }),
  });
  if (!response.ok) throw new Error(`speech ${response.status}`);
  return response.blob();
};

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

/** Finds "hey nova ..." (or "ok/hi nova", or just "nova ...") and returns what follows the name. */
export const matchWakeWord = (transcript: string, name: string): string | null => {
  const text = normalise(transcript);
  const wake = normalise(name);
  const match = text.match(new RegExp(`(?:^|\\b)(?:(?:hey|hi|ok|okay|hello)\\s+)?${wake}\\b(.*)$`));
  return match ? match[1].trim() : null;
};

interface Options {
  name: string;
  wakeEnabled: boolean;
  onCommand: (text: string) => void;
  onError: (message: string) => void;
  /** Hands-free conversation ended because the student went quiet. */
  onConversationEnd?: () => void;
}

export const useVoice = ({ name, wakeEnabled, onCommand, onError, onConversationEnd }: Options) => {
  const [state, setState] = useState<VoiceState>('off');
  const [heard, setHeard] = useState('');
  /** Microphone level while recording a command, 0-1, for the live meter. */
  const [level, setLevel] = useState(0);
  /** Hands-free: after each reply, listen again until the student goes quiet or says bye. */
  const [conversation, setConversationState] = useState(false);
  const conversationRef = useRef(false);
  const recognition = useRef<any>(null);
  const mode = useRef<'idle' | 'wake' | 'command'>('idle');
  const busy = useRef(false); // true while a command is being answered or spoken
  const latest = useRef({ name, wakeEnabled, onCommand, onError, onConversationEnd });
  latest.current = { name, wakeEnabled, onCommand, onError, onConversationEnd };

  const setConversation = useCallback((on: boolean) => {
    conversationRef.current = on;
    setConversationState(on);
  }, []);
  const recording = useRef<{ finish: (send: boolean) => void } | null>(null);
  const playing = useRef<HTMLAudioElement | null>(null);
  const captureRef = useRef<() => void>(() => undefined);

  useEffect(() => { serverVoiceReady(); }, []);

  const stop = useCallback(() => {
    const current = recognition.current;
    recognition.current = null;
    if (current) {
      current.onend = null;
      current.onresult = null;
      current.onerror = null;
      try { current.abort(); } catch { /* already stopped */ }
    }
  }, []);

  const start = useCallback((next: 'wake' | 'command') => {
    if (!SpeechRecognitionImpl) return;
    stop();
    mode.current = next;
    const rec = new SpeechRecognitionImpl();
    rec.lang = 'en-US';
    rec.continuous = next === 'wake';
    rec.interimResults = true;

    rec.onresult = (event: any) => {
      const result = event.results[event.results.length - 1];
      const transcript: string = result[0].transcript;
      setHeard(transcript);
      if (mode.current === 'wake') {
        const rest = matchWakeWord(transcript, latest.current.name);
        if (rest === null) return;
        if (result.isFinal && rest.split(' ').length >= 2) {
          // "Hey Nova, remind me ..." in one breath
          busy.current = true;
          stop();
          latest.current.onCommand(rest);
        } else if (result.isFinal || rest === '') {
          // Just the wake word: now capture the command itself.
          captureRef.current();
        }
      } else if (result.isFinal) {
        busy.current = true;
        stop();
        setState('off');
        const command = matchWakeWord(transcript, latest.current.name) || transcript;
        if (command.trim()) latest.current.onCommand(command.trim());
        else busy.current = false;
      }
    };
    rec.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        latest.current.onError('Microphone access is blocked. Allow it in the browser to talk to Nova.');
        mode.current = 'idle';
      } else if (event.error === 'audio-capture') {
        latest.current.onError('No microphone was found.');
        mode.current = 'idle';
      }
    };
    rec.onend = () => {
      recognition.current = null;
      if (busy.current || recording.current) return;
      // Chrome ends recognition after silence; keep waiting for the wake word while it's on.
      if (mode.current === 'command' && conversationRef.current) {
        // Browser recognition heard nothing in a hands-free conversation: it ends.
        setConversation(false);
        latest.current.onConversationEnd?.();
      }
      if (mode.current !== 'idle' && latest.current.wakeEnabled) {
        window.setTimeout(() => !busy.current && !recording.current && recognition.current === null && start('wake'), 250);
      } else {
        mode.current = 'idle';
        setState('off');
      }
    };

    try {
      rec.start();
      recognition.current = rec;
      setState(next === 'wake' ? 'waiting' : 'listening');
    } catch {
      /* start() throws if a session is already running; the onend restart covers it */
    }
  }, [stop]);

  const backToWaiting = useCallback(() => {
    busy.current = false;
    if (latest.current.wakeEnabled) start('wake');
    else setState('off');
  }, [start]);

  /** Records one command until the student pauses, then has the server transcribe it. */
  const recordForServer = useCallback(async () => {
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      latest.current.onError('Microphone access is blocked. Allow it in the browser to talk to Nova.');
      return;
    }
    mode.current = 'command';
    setHeard('');
    setState('listening');
    const type = pickType();
    const recorder = new MediaRecorder(media, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };

    // Watch the level to notice when they've finished talking.
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const context = new AudioCtx();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(media).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const began = Date.now();
    let spoke = false;
    let lastLoud = began;
    let send = true;

    const finish = (shouldSend: boolean) => {
      send = shouldSend;
      if (recorder.state === 'recording') recorder.stop();
    };
    recording.current = { finish };
    const meter = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += (v - 128) ** 2;
      const level = Math.sqrt(sum / samples.length);
      setLevel(Math.min(1, level / 40));
      const now = Date.now();
      if (level > 9) { spoke = true; lastLoud = now; }
      if ((spoke && now - lastLoud > SILENCE_MS) || (!spoke && now - began > NO_SPEECH_MS) || now - began > MAX_COMMAND_MS) finish(spoke);
    }, 100);

    recorder.onstop = async () => {
      window.clearInterval(meter);
      media.getTracks().forEach(t => t.stop());
      context.close().catch(() => {});
      recording.current = null;
      mode.current = 'idle';
      setLevel(0);
      const audio = new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' });
      if (!send || audio.size < 1200 || !spoke) {
        // Nothing said (or cancelled). In a hands-free conversation, silence ends it.
        if (conversationRef.current) { setConversation(false); latest.current.onConversationEnd?.(); }
        backToWaiting();
        return;
      }
      busy.current = true;
      setHeard('…');
      try {
        const text = await transcribe(audio);
        setHeard(text);
        setState('off');
        const command = matchWakeWord(text, latest.current.name) ?? text;
        if (command.trim()) latest.current.onCommand(command.trim());
        else backToWaiting();
      } catch (e) {
        busy.current = false;
        setState('off');
        latest.current.onError(e instanceof Error ? e.message : "Couldn't hear that. Try again or type.");
      }
    };
    recorder.start(250);
  }, [backToWaiting, setConversation]);

  /** Captures one command: on the server when it's set up, otherwise in the browser. */
  const captureCommand = useCallback(async () => {
    stop();
    if (recordingSupported() && await serverVoiceReady()) { recordForServer(); return; }
    if (SpeechRecognitionImpl) { start('command'); return; }
    latest.current.onError('Voice isn’t available in this browser. You can type to Nova instead.');
  }, [start, stop, recordForServer]);
  captureRef.current = captureCommand;

  /** Tap-to-talk: listen for one command now. */
  const listen = useCallback(() => {
    window.speechSynthesis?.cancel();
    playing.current?.pause();
    busy.current = false;
    captureCommand();
  }, [captureCommand]);

  /** The mic button while listening: send what's been said so far (or stop listening). */
  const stopListening = useCallback(() => {
    if (recording.current) { recording.current.finish(true); return; }
    mode.current = 'idle';
    stop();
    backToWaiting();
  }, [stop, backToWaiting]);

  const speakInBrowser = (text: string, resume: () => void) => {
    if (!('speechSynthesis' in window)) { resume(); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    utterance.voice =
      voices.find(v => /en-(GB|US)/.test(v.lang) && /Google|Natural|Microsoft/.test(v.name)) ||
      voices.find(v => v.lang.startsWith('en')) ||
      null;
    utterance.rate = 1.03;
    utterance.onend = resume;
    utterance.onerror = resume;
    window.speechSynthesis.speak(utterance);
  };

  /**
   * Speaks text. After a reply: in a hands-free conversation (or when Nova asked a question) it
   * listens again; otherwise it goes back to waiting. `readOnly` just reads a message aloud.
   */
  const speak = useCallback((text: string, muted: boolean, readOnly = false) => {
    const resume = () => {
      busy.current = false;
      if (readOnly) { setState(recording.current ? 'listening' : 'off'); return; }
      if (conversationRef.current || text.trim().endsWith('?')) captureRef.current();
      else if (latest.current.wakeEnabled) start('wake');
      else setState('off');
    };
    if (muted) { resume(); return; }
    setState('speaking');
    serverVoiceReady().then(async ok => {
      if (!ok) { speakInBrowser(text, resume); return; }
      try {
        const audio = new Audio(URL.createObjectURL(await fetchSpeech(text)));
        playing.current = audio;
        audio.onended = () => { URL.revokeObjectURL(audio.src); playing.current = null; resume(); };
        audio.onerror = () => { playing.current = null; speakInBrowser(text, resume); };
        await audio.play();
      } catch {
        playing.current = null;
        speakInBrowser(text, resume);
      }
    });
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Stops Nova talking right away; `listen` then takes what the student says next. */
  const stopSpeaking = useCallback(() => {
    playing.current?.pause();
    playing.current = null;
    window.speechSynthesis?.cancel();
  }, []);

  /** Cut in while Nova is speaking: stop it and listen. */
  const interrupt = useCallback(() => {
    stopSpeaking();
    busy.current = false;
    captureRef.current();
  }, [stopSpeaking]);

  /** Call when a command finished without speaking (e.g. it failed). */
  const done = useCallback(() => {
    recording.current?.finish(false);
    backToWaiting();
  }, [backToWaiting]);

  /** Ends hands-free mode and anything in progress. */
  const endConversation = useCallback(() => {
    setConversation(false);
    stopSpeaking();
    recording.current?.finish(false);
    mode.current = 'idle';
    stop();
    busy.current = false;
    if (latest.current.wakeEnabled) start('wake'); else setState('off');
  }, [setConversation, stopSpeaking, stop, start]);

  // Turn wake-word listening on and off with the setting.
  useEffect(() => {
    if (!SpeechRecognitionImpl) return;
    if (wakeEnabled && mode.current === 'idle' && !busy.current) start('wake');
    if (!wakeEnabled && mode.current === 'wake') {
      mode.current = 'idle';
      stop();
      setState('off');
    }
  }, [wakeEnabled, start, stop]);

  useEffect(() => () => {
    mode.current = 'idle';
    stop();
    recording.current?.finish(false);
    playing.current?.pause();
    window.speechSynthesis?.cancel();
  }, [stop]);

  return { state, heard, level, conversation, setConversation, listen, stopListening, speak, stopSpeaking, interrupt, endConversation, done };
};
