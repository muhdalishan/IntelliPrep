import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowUp, ArrowUpRight, AudioLines, Bell, CalendarDays, Check, Copy, FileText, GraduationCap,
  HelpCircle, Lightbulb, ListTodo, Maximize2, Mic, Minimize2, NotebookPen, PhoneOff, Plus, Settings2, Square,
  StickyNote, Trash2, Volume2, VolumeX, X,
} from 'lucide-react';
import { cn } from './UIComponents';
import { speechSupported, useVoice } from '../hooks/useVoice';
import {
  AssistantAction, AssistantSuggestion, AssistantTurn, CommandResult, loadSubjects, runActions, sendCommand, streamCommand,
} from '../services/assistantService';
import { allReminders, formatDue, markReminderFired } from '../services/studyStore';
import { fetchInbox, markSeen } from '../services/reminderService';
import { listAccountSubjects } from '../services/workspaceService';

const NovaMarkdown = lazy(() => import('./NovaMarkdown'));

// The one assistant: a study tutor you type or talk to, who also saves notes, sets reminders,
// adds tasks, records exam dates and opens sections, and suggests those when it notices
// something worth keeping. Talking starts a hands-free conversation: Nova answers out loud and
// listens again until you go quiet, say bye, or press End.

const SECTION_NAMES: Record<string, string> = {
  dashboard: 'your dashboard', overview: 'Overview', upload: 'Documents', summary: 'Summaries', flashcards: 'Flashcards',
  diagrams: 'Diagrams', quiz: 'Quiz', exam: 'Timed Exam', 'weak-topics': 'Weak Topics', 'guess-engine': 'Exam Guess', studyroom: 'Study groups',
  kanban: 'Planner', moodboard: 'Boards', reminders: 'Reminders',
};

type ReceiptKind = 'note' | 'reminder' | 'task' | 'open' | 'exam' | 'warning' | 'source';
interface Receipt { kind: ReceiptKind; text: string; /** For sources: the sentence the answer came from. */ quote?: string }
interface Offer extends AssistantSuggestion { id: string; status: 'open' | 'added' | 'dismissed' | 'failed' }

interface Message extends AssistantTurn {
  id: string;
  receipts?: Receipt[];
  offers?: Offer[];
  followUps?: string[];
}

const RECEIPT_ICON: Record<ReceiptKind, React.ElementType> = {
  note: StickyNote, reminder: Bell, task: ListTodo, open: ArrowUpRight, exam: CalendarDays, warning: AlertTriangle, source: FileText,
};

const STARTERS = [
  { text: 'Explain a hard topic with an example', icon: Lightbulb },
  { text: 'Quiz me with 3 quick questions', icon: HelpCircle },
  { text: 'Help me plan revision for my exam', icon: GraduationCap },
  { text: 'Remind me to revise tomorrow at 9', icon: Bell },
];

const STORE_KEY = 'nova_chat';
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const loadChat = (): Message[] => {
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]'); } catch { return []; }
};

const subjectNames = (accountNames: Record<string, string>) =>
  ({ ...accountNames, ...Object.fromEntries(loadSubjects().map(s => [s.id, s.name])) });

const describeAction = (action: AssistantAction, currentSubjectId: string | null, accountNames: Record<string, string>): Receipt => {
  const names = subjectNames(accountNames);
  const sid = action.subject_id ?? currentSubjectId;
  const subject = sid ? names[sid] ?? 'this subject' : null;
  switch (action.type) {
    case 'set_reminder':
      return { kind: 'reminder', text: `Reminder ${formatDue(action.due ?? '')}: ${action.title}` };
    case 'add_note':
      return { kind: 'note', text: `Note “${action.title}” saved to ${subject ? `${subject}’s board` : 'your board'}` };
    case 'add_task':
      return { kind: 'task', text: `Task added to ${subject ?? 'the'} planner: ${action.title}` };
    case 'set_exam_date': {
      const day = action.due ? new Date(`${action.due.slice(0, 10)}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
      return { kind: 'exam', text: `${subject ?? 'Exam'} exam date set to ${day}` };
    }
    default:
      return { kind: 'open', text: `Opened ${SECTION_NAMES[action.section ?? ''] ?? action.section}` };
  }
};

const offerLabel = (action: AssistantAction, currentSubjectId: string | null, accountNames: Record<string, string>) => {
  const names = subjectNames(accountNames);
  const subject = names[action.subject_id ?? currentSubjectId ?? ''];
  switch (action.type) {
    case 'set_reminder': return `Remind me ${formatDue(action.due ?? '')}: ${action.title}`;
    case 'add_note': return `Save a note: ${action.title}`;
    case 'add_task': return `Add to ${subject ?? 'the'} plan: ${action.title}`;
    case 'set_exam_date': {
      const day = action.due ? new Date(`${action.due.slice(0, 10)}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
      return `Set ${subject ?? 'the'} exam date to ${day}`;
    }
    default: return `Open ${SECTION_NAMES[action.section ?? ''] ?? action.section}`;
  }
};

// A short rising tone when the assistant starts listening after hearing its name.
const chime = () => {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch { /* audio not available */ }
};

const askNotificationPermission = () => {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
};

const IconButton: React.FC<{ label: string; onClick: () => void; active?: boolean; children: React.ReactNode }> = ({ label, onClick, active, children }) => (
  <button
    onClick={onClick}
    title={label}
    aria-label={label}
    className={cn(
      'flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/[.06] dark:hover:text-white',
      active && 'bg-gray-100 text-gray-900 dark:bg-white/[.08] dark:text-white',
    )}
  >
    {children}
  </button>
);

const Avatar: React.FC<{ live?: boolean }> = ({ live }) => (
  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white', live ? 'bg-red-500' : 'bg-primary-600')}>
    <AudioLines className="h-3.5 w-3.5" />
  </span>
);

const Thinking: React.FC = () => (
  <div className="flex items-center gap-2.5" aria-label="Thinking">
    <Avatar />
    <span className="flex gap-1 rounded-2xl rounded-tl-md bg-gray-100 px-3.5 py-3 dark:bg-white/[.06]">
      {[0, 1, 2].map(i => (
        <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  </div>
);

export const NovaAssistant: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // Chat screens have their own message box at the bottom; sit above it instead of on its Send button.
  const [composer, setComposer] = useState<false | 'above' | 'beside-panel'>(false);
  const aboveComposer = composer !== false;
  useEffect(() => {
    const onComposer = (e: Event) => setComposer((e as CustomEvent<false | 'above' | 'beside-panel'>).detail || false);
    window.addEventListener('chat-composer', onComposer);
    return () => window.removeEventListener('chat-composer', onComposer);
  }, []);
  const currentSubjectId = location.pathname.match(/^\/subject\/([^/?]+)/)?.[1] ?? null;
  const [isOpen, setIsOpen] = useState(false);
  const [wide, setWide] = useState(false);

  const [accountNames, setAccountNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isOpen) return;
    listAccountSubjects()
      .then(list => setAccountNames(Object.fromEntries(list.map(s => [s.id, s.name]))))
      .catch(() => {});
  }, [isOpen]);
  const subjectName = currentSubjectId
    ? loadSubjects().find(s => s.id === currentSubjectId)?.name ?? accountNames[currentSubjectId]
    : undefined;
  const [name, setName] = useState(() => localStorage.getItem('nova_name') || 'Nova');
  const [wakeEnabled, setWakeEnabled] = useState(() => localStorage.getItem('nova_wake') === 'true' && speechSupported);
  const [muted, setMuted] = useState(() => localStorage.getItem('nova_muted') === 'true');
  const [showSettings, setShowSettings] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState<Message[]>(loadChat);
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const assistantName = name.trim() || 'Nova';

  useEffect(() => { localStorage.setItem('nova_name', name); }, [name]);
  useEffect(() => { localStorage.setItem('nova_wake', String(wakeEnabled)); }, [wakeEnabled]);
  useEffect(() => { localStorage.setItem('nova_muted', String(muted)); }, [muted]);
  useEffect(() => {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-40))); } catch { /* storage full */ }
  }, [messages]);

  // The Settings page changes the name, wake word and voice; follow along.
  useEffect(() => {
    const sync = () => {
      setName(localStorage.getItem('nova_name') || 'Nova');
      setWakeEnabled(localStorage.getItem('nova_wake') === 'true' && speechSupported);
      setMuted(localStorage.getItem('nova_muted') === 'true');
    };
    window.addEventListener('nova-settings', sync);
    return () => window.removeEventListener('nova-settings', sync);
  }, []);

  // Other screens (e.g. Weak topics) open the assistant with a question ready to send.
  useEffect(() => {
    const open = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      setIsOpen(true);
      setShowSettings(false);
      if (message) setTyped(message);
    };
    window.addEventListener('open-tutor', open);
    return () => window.removeEventListener('open-tutor', open);
  }, []);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const accountNamesRef = useRef(accountNames);
  accountNamesRef.current = accountNames;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const speakRef = useRef<(text: string, muted: boolean, readOnly?: boolean) => void>(() => {});
  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, thinking, isOpen]);

  const handleCommand = useCallback(async (text: string, spoken: boolean) => {
    setIsOpen(true);
    setShowSettings(false);
    setThinking(true);
    setNotice(null);
    setMessages(m => [...m, { id: newId(), role: 'user', text }]);

    const history = messagesRef.current.map(({ role, text }) => ({ role, text }));
    // Typed messages show the reply as it's written; spoken ones wait for the whole answer,
    // which is what gets read aloud.
    const replyId = newId();
    let shown = false;
    const result: CommandResult = spoken
      ? await sendCommand(text, assistantName, currentSubjectId, history, true)
      : await streamCommand(text, assistantName, currentSubjectId, history, soFar => {
          if (!shown) {
            shown = true;
            setThinking(false);
            setMessages(m => [...m, { id: replyId, role: 'assistant' as const, text: soFar }].slice(-40));
          } else {
            setMessages(m => m.map(msg => (msg.id === replyId ? { ...msg, text: soFar } : msg)));
          }
        });
    let destination: string | null = null;
    try {
      destination = await runActions(result.actions, currentSubjectId);
    } catch (error) {
      result.skipped.push(error instanceof Error ? error.message : "Something couldn't be saved.");
    }
    const receipts: Receipt[] = [
      ...result.actions.map(a => describeAction(a, currentSubjectId, accountNamesRef.current)),
      ...result.skipped.map(t => ({ kind: 'warning' as const, text: t })),
      ...(result.sources ?? []).map(s => ({
        kind: 'source' as const,
        text: `${s.filename}, ${s.page_start === s.page_end ? `p. ${s.page_start}` : `pp. ${s.page_start}-${s.page_end}`}`,
        quote: s.quote || undefined,
      })),
    ];
    if (result.actions.some(a => a.type === 'set_reminder')) askNotificationPermission();
    const reply = {
      id: replyId,
      role: 'assistant' as const,
      text: result.reply,
      receipts,
      offers: (result.suggestions ?? []).map(s => ({ ...s, id: newId(), status: 'open' as const })),
      followUps: result.follow_ups ?? [],
    };
    // The streamed message (if any) becomes the full answer, with its sources and actions.
    setMessages(m => (m.some(msg => msg.id === replyId)
      ? m.map(msg => (msg.id === replyId ? reply : msg))
      : [...m, reply].slice(-40)));
    setThinking(false);
    if (destination) navigate(destination);
    if (spoken) {
      if (result.end_conversation) voiceRef.current?.setConversation(false);
      speakRef.current(result.speech || result.reply, mutedRef.current);
    }
  }, [assistantName, currentSubjectId, navigate]);

  const voice = useVoice({
    name: assistantName,
    wakeEnabled,
    onCommand: text => {
      // Talking (after the wake word or the mic) is a conversation: Nova keeps listening.
      voiceRef.current?.setConversation(true);
      handleCommand(text, true);
    },
    onError: message => {
      setNotice(message);
      setWakeEnabled(false);
      voiceRef.current?.endConversation();
    },
    onConversationEnd: () => setNotice(null),
  });
  voiceRef.current = voice;
  speakRef.current = voice.speak;

  // Hearing the wake word opens the panel with a chime.
  const previousState = useRef(voice.state);
  useEffect(() => {
    if (previousState.current === 'waiting' && voice.state === 'listening') {
      chime();
      setIsOpen(true);
    }
    previousState.current = voice.state;
  }, [voice.state]);

  // Due in-app reminders pop up and are spoken: from the server's inbox, and any still kept in this browser.
  useEffect(() => {
    const announce = (message: string) => {
      setNotice(`Reminder: ${message}`);
      setIsOpen(true);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`${name} reminder`, { body: message });
      }
      speakRef.current(`Reminder: ${message}`, mutedRef.current, true);
    };
    const check = async () => {
      const now = Date.now();
      for (const { subjectId, reminder } of allReminders()) {
        if (reminder.fired || !reminder.date.includes('T')) continue;
        if (new Date(reminder.date).getTime() > now) continue;
        markReminderFired(subjectId, reminder.id);
        announce(reminder.message);
      }
      try {
        for (const reminder of await fetchInbox()) {
          await markSeen(reminder.id);
          announce(reminder.subject_name ? `${reminder.subject_name}: ${reminder.message}` : reminder.message);
        }
      } catch {
        // Server unreachable: the browser-kept reminders above still work.
      }
    };
    check();
    const timer = window.setInterval(check, 20_000);
    return () => window.clearInterval(timer);
  }, [name]);

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || thinking) return;
    setTyped('');
    // Typing takes over from talking.
    if (voice.conversation || voice.state !== 'off') voice.endConversation();
    const greeting = new RegExp(`^\\s*(?:(?:hey|hi|ok|okay|hello)\\s+)?${assistantName}\\b[\\s,:.!-]*`, 'i');
    handleCommand(text.replace(greeting, '').trim() || text, false);
  };

  const startTalking = () => {
    window.speechSynthesis?.cancel();
    voice.setConversation(true);
    voice.listen();
  };

  const acceptOffer = async (messageId: string, offer: Offer) => {
    const mark = (status: Offer['status']) =>
      setMessages(ms => ms.map(m => (m.id === messageId ? { ...m, offers: m.offers?.map(o => (o.id === offer.id ? { ...o, status } : o)) } : m)));
    try {
      const destination = await runActions([offer.action], currentSubjectId);
      mark('added');
      if (offer.action.type === 'set_reminder') askNotificationPermission();
      if (destination) navigate(destination);
    } catch {
      mark('failed');
    }
  };

  const dismissOffer = (messageId: string, offerId: string) =>
    setMessages(ms => ms.map(m => (m.id === messageId ? { ...m, offers: m.offers?.map(o => (o.id === offerId ? { ...o, status: 'dismissed' } : o)) } : m)));

  const copyMessage = async (message: Message) => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(message.id);
      window.setTimeout(() => setCopied(c => (c === message.id ? null : c)), 1500);
    } catch { /* clipboard blocked */ }
  };

  const saveChatAsNote = () => send('Turn our conversation so far into clear study notes and save them as a note.');

  const listening = voice.state === 'listening';
  const speaking = voice.state === 'speaking';
  const live = voice.conversation || listening || speaking;
  const status = thinking
    ? 'Thinking…'
    : listening ? 'Listening'
    : speaking ? 'Speaking'
    : wakeEnabled ? `Say “Hey ${name}”`
    : subjectName ? `Helping with ${subjectName}` : 'Your study assistant';
  const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');

  return (
    <div className={cn("fixed right-4 z-50 flex flex-col items-end sm:right-5", aboveComposer ? "bottom-36 lg:bottom-28" : "bottom-20 lg:bottom-5", composer === 'beside-panel' && "xl:right-[21.5rem]")}>
      {isOpen && (
        <div
          className={cn(
            'mb-3 flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl ip-sheet dark:border-white/[.08] dark:bg-gray-900',
            'max-md:fixed max-md:inset-x-2 max-md:bottom-[7.5rem] max-md:top-14 max-md:w-auto',
            wide ? 'md:h-[calc(100dvh-6rem)] md:w-[min(760px,calc(100vw-3rem))]' : 'md:h-[min(680px,calc(100dvh-6rem))] md:w-[440px]',
          )}
          role="dialog"
          aria-label={`${name}, your study assistant`}
        >
          {/* Header */}
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-gray-100 px-3 dark:border-white/[.06]">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar live={listening} />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold leading-tight text-gray-900 dark:text-white">{name}</p>
                <p className="flex items-center gap-1.5 truncate text-[11.5px] text-gray-500 dark:text-gray-400" aria-live="polite">
                  <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', listening ? 'animate-pulse bg-red-500' : speaking ? 'bg-primary-500' : thinking ? 'animate-pulse bg-amber-500' : 'bg-emerald-500')} />
                  {status}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center">
              {messages.length > 1 && !showSettings && (
                <IconButton label="Save this chat as notes" onClick={saveChatAsNote}><NotebookPen className="h-4 w-4" /></IconButton>
              )}
              {messages.length > 0 && !showSettings && (
                <IconButton label="New chat" onClick={() => { setMessages([]); setNotice(null); voice.endConversation(); }}><Trash2 className="h-4 w-4" /></IconButton>
              )}
              <IconButton label={muted ? 'Turn spoken replies on' : 'Mute spoken replies'} onClick={() => setMuted(!muted)}>
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </IconButton>
              <span className="hidden md:block">
                <IconButton label={wide ? 'Smaller' : 'Larger'} onClick={() => setWide(!wide)}>
                  {wide ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </IconButton>
              </span>
              <IconButton label="Assistant settings" active={showSettings} onClick={() => setShowSettings(!showSettings)}><Settings2 className="h-4 w-4" /></IconButton>
              <IconButton label="Close" onClick={() => setIsOpen(false)}><X className="h-4 w-4" /></IconButton>
            </div>
          </div>

          {showSettings ? (
            <div className="flex-1 space-y-5 overflow-y-auto p-4 text-[13px] text-gray-800 dark:text-gray-200">
              <label className="block">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Assistant name</span>
                <input
                  value={name}
                  onChange={e => setName(e.target.value.replace(/[^a-zA-Z ]/g, '').slice(0, 20) || '')}
                  onBlur={() => !name.trim() && setName('Nova')}
                  className="mt-1.5 h-9 w-full rounded-lg border border-gray-200 bg-transparent px-3 outline-none focus:border-primary-500/70 dark:border-white/[.09]"
                />
                <span className="mt-1 block text-xs text-gray-500">Short, clear names work best, e.g. Nova, Atlas, Echo.</span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={wakeEnabled}
                  disabled={!speechSupported}
                  onChange={() => { setWakeEnabled(!wakeEnabled); askNotificationPermission(); }}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  <span className="block font-medium">Listen for “Hey {name}”</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">
                    Keeps the microphone on while IntelliPrep is open, listening only for the name. Works in Chrome, Edge and Safari.
                  </span>
                </span>
              </label>
              <div className="rounded-lg border border-gray-200 p-3 text-xs leading-relaxed text-gray-500 dark:border-white/[.07]">
                <p className="mb-1 font-medium text-gray-700 dark:text-gray-300">Try saying or typing</p>
                “Explain Dijkstra with an example” · “Make notes on what we just covered” · “Remind me to revise hashing tomorrow at 9” ·
                “My DSA exam is on 15 December” · “Add practise AVL rotations to my plan” · “Open my flashcards”.
              </div>
              <button onClick={() => setShowSettings(false)} className="h-9 w-full rounded-lg bg-primary-600 text-[13px] font-medium text-white hover:bg-primary-500">Done</button>
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
                {notice && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                    <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span className="flex-1">{notice}</span>
                    <button onClick={() => setNotice(null)} aria-label="Dismiss" className="opacity-60 hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
                  </div>
                )}

                {messages.length === 0 && (
                  <div className="pt-4">
                    <Avatar />
                    <p className="mt-3 text-[17px] font-semibold text-gray-900 dark:text-white">Hi, I’m {name}.</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
                      Ask me anything you’re studying. I explain step by step, quiz you, make notes, set reminders and keep your plan up to date.
                      Tap the mic to talk; I’ll keep listening until you’re done.
                    </p>
                    <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {STARTERS.map(starter => (
                        <button
                          key={starter.text}
                          onClick={() => send(starter.text)}
                          className="flex items-start gap-2.5 rounded-xl border border-gray-200 p-3 text-left text-[13px] text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-white/[.07] dark:text-gray-300 dark:hover:border-white/[.14] dark:hover:bg-white/[.03]"
                        >
                          <starter.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" />
                          {starter.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map(msg => (
                  msg.role === 'user' ? (
                    <div key={msg.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-gray-900 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white dark:bg-white/[.1]">
                      {msg.text}
                    </div>
                  ) : (
                    <div key={msg.id} className="group flex gap-2.5">
                      <Avatar />
                      <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
                        <Suspense fallback={<p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-gray-800 dark:text-gray-200">{msg.text}</p>}>
                          <NovaMarkdown text={msg.text} />
                        </Suspense>

                        {/* What Nova did, and where its answer came from */}
                        {msg.receipts && msg.receipts.some(r => r.kind !== 'source') && (
                          <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-white/[.08]">
                            {msg.receipts.filter(r => r.kind !== 'source').map((receipt, i) => {
                              const Icon = RECEIPT_ICON[receipt.kind];
                              return (
                                <div key={i} className={cn('flex items-start gap-2.5 border-t border-gray-100 px-3 py-2 text-[12.5px] first:border-t-0 dark:border-white/[.05]',
                                  receipt.kind === 'warning' ? 'text-amber-700 dark:text-amber-300' : 'text-gray-700 dark:text-gray-300')}>
                                  <Icon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', receipt.kind === 'warning' ? '' : 'text-emerald-600 dark:text-emerald-400')} />
                                  <span className="min-w-0 flex-1">{receipt.text}</span>
                                  {receipt.kind !== 'warning' && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Done" />}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {msg.receipts && msg.receipts.some(r => r.kind === 'source') && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap gap-1.5">
                              {msg.receipts.filter(r => r.kind === 'source').map((r, i) => (
                                <span key={i} className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600 dark:bg-white/[.06] dark:text-gray-300">
                                  <FileText className="h-3 w-3" /> {r.text}
                                </span>
                              ))}
                            </div>
                            {msg.receipts.filter(r => r.kind === 'source' && r.quote).slice(0, 2).map((r, i) => (
                              <figure key={i} className="border-l-2 border-gray-300 pl-2.5 text-[11.5px] leading-snug dark:border-white/15">
                                <blockquote className="text-gray-600 dark:text-gray-300">“{r.quote}”</blockquote>
                                <figcaption className="mt-0.5 text-[10.5px] text-gray-400">{r.text}</figcaption>
                              </figure>
                            ))}
                          </div>
                        )}

                        {/* Things Nova noticed, for the student to accept */}
                        {msg.offers?.filter(o => o.status !== 'dismissed').map(offer => (
                          <div key={offer.id} className="rounded-xl border border-primary-500/25 bg-primary-500/[.04] p-3">
                            <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-primary-700 dark:text-primary-300">
                              <Lightbulb className="h-3.5 w-3.5" /> {offer.reason || 'Worth keeping?'}
                            </p>
                            <p className="mt-1 text-[13px] text-gray-800 dark:text-gray-200">{offerLabel(offer.action, currentSubjectId, accountNames)}</p>
                            <div className="mt-2.5 flex items-center gap-2">
                              {offer.status === 'added' ? (
                                <span className="flex items-center gap-1 text-[12px] font-medium text-emerald-600 dark:text-emerald-400"><Check className="h-3.5 w-3.5" /> Added</span>
                              ) : offer.status === 'failed' ? (
                                <span className="text-[12px] text-amber-700 dark:text-amber-300">Couldn’t add that. Try asking {name} directly.</span>
                              ) : (
                                <>
                                  <button onClick={() => acceptOffer(msg.id, offer)} className="inline-flex h-7 items-center gap-1 rounded-lg bg-primary-600 px-2.5 text-[12px] font-medium text-white hover:bg-primary-500">
                                    <Plus className="h-3.5 w-3.5" /> Add
                                  </button>
                                  <button onClick={() => dismissOffer(msg.id, offer.id)} className="h-7 rounded-lg px-2.5 text-[12px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/[.06] dark:hover:text-white">
                                    No thanks
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}

                        <div className="flex items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
                          <IconButton label={copied === msg.id ? 'Copied' : 'Copy'} onClick={() => copyMessage(msg)}>
                            {copied === msg.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          </IconButton>
                          <IconButton label="Read aloud" onClick={() => voice.speak(msg.text.replace(/[#*`$|>_-]/g, ' '), false, true)}>
                            <Volume2 className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>

                        {msg.id === lastAssistant?.id && !thinking && msg.followUps && msg.followUps.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {msg.followUps.map(f => (
                              <button key={f} onClick={() => send(f)} className="rounded-full border border-gray-200 px-3 py-1.5 text-left text-[12px] text-gray-700 transition-colors hover:border-primary-400 hover:text-primary-700 dark:border-white/[.1] dark:text-gray-300 dark:hover:border-primary-500 dark:hover:text-primary-300">
                                {f}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                ))}

                {thinking && <Thinking />}
                <div ref={bottomRef} />
              </div>

              {/* Hands-free conversation */}
              {live && (
                <div className="mx-3 mb-2 flex items-center gap-3 rounded-2xl bg-gray-900 px-3 py-2.5 text-white dark:bg-white/[.07]">
                  <button
                    onClick={speaking ? voice.interrupt : listening ? voice.stopListening : startTalking}
                    aria-label={speaking ? 'Interrupt and talk' : listening ? 'Done talking' : 'Talk'}
                    className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"
                  >
                    <span
                      className={cn('absolute inset-0 rounded-full transition-transform duration-100', listening ? 'bg-red-500' : speaking ? 'bg-primary-500' : 'bg-white/20')}
                      style={{ transform: `scale(${listening ? 0.75 + voice.level * 0.5 : speaking ? 0.95 : 0.75})` }}
                    />
                    {speaking ? <Square className="relative h-3.5 w-3.5 fill-current" /> : <Mic className="relative h-4 w-4" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">
                      {thinking ? 'Thinking…' : listening ? (voice.heard === '…' ? 'Got it…' : 'Listening…') : speaking ? 'Speaking' : 'Your turn'}
                    </p>
                    <p className="truncate text-[11.5px] text-white/60">
                      {speaking ? 'Tap to interrupt and talk' : listening ? 'Pause when you’re done' : 'Tap the mic to talk'}
                    </p>
                  </div>
                  <button onClick={voice.endConversation} className="flex h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[12px] font-medium hover:bg-white/20">
                    <PhoneOff className="h-3.5 w-3.5" /> End
                  </button>
                </div>
              )}

              {/* Composer */}
              <form onSubmit={e => { e.preventDefault(); send(typed); }} className="m-3 mt-0 rounded-2xl border border-gray-200 bg-white focus-within:border-gray-300 dark:border-white/[.09] dark:bg-white/[.02] dark:focus-within:border-white/[.18]">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={typed}
                  onChange={e => {
                    setTyped(e.target.value);
                    e.target.style.height = 'auto';
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                  }}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(typed); } }}
                  placeholder={listening ? 'Listening… or type instead' : `Ask ${name} anything…`}
                  aria-label={`Message ${name}`}
                  className="block max-h-36 w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-[13.5px] text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100"
                />
                <div className="flex items-center justify-between px-2 pb-2">
                  <span className="truncate pl-1.5 text-[11px] text-gray-400">{subjectName ? `In ${subjectName}` : 'Enter to send · Shift+Enter for a new line'}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={live ? voice.endConversation : startTalking}
                      disabled={thinking && !live}
                      className={cn('flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:opacity-40',
                        live ? 'bg-red-500 text-white hover:bg-red-600' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/[.06] dark:hover:text-white')}
                      title={live ? 'End voice conversation' : 'Talk'}
                      aria-label={live ? 'End voice conversation' : `Talk to ${name}`}
                    >
                      {live ? <PhoneOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </button>
                    <button
                      type="submit"
                      aria-label="Send"
                      disabled={thinking || !typed.trim()}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white hover:bg-gray-700 disabled:opacity-30 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      )}

      {/* Launcher */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-medium shadow-lg',
          listening
            ? 'border-red-500 bg-red-500 text-white'
            : 'border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-white/[.1] dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700',
        )}
        title={wakeEnabled ? `Ask ${name}, or say “Hey ${name}”` : `Ask ${name}`}
        aria-label={isOpen ? `Close ${name}` : `Ask ${name}`}
      >
        {isOpen ? <X className="h-4 w-4" /> : listening ? <Mic className="h-4 w-4" /> : <AudioLines className="h-4 w-4 text-primary-500" />}
        <span>{isOpen ? 'Close' : `Ask ${name}`}</span>
        {wakeEnabled && !isOpen && <span className="h-1.5 w-1.5 rounded-full bg-primary-500" aria-hidden="true" />}
      </button>
    </div>
  );
};
