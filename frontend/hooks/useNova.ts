import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ASSISTANT, assistantName as savedName } from '../services/assistantName';
import { askNotificationPermission, describeAction, loadChat, Message, newId, Offer, Receipt, saveChat } from '../components/nova/model';
import { CommandResult, loadSubjects, runActions, streamCommand } from '../services/assistantService';
import { fetchInbox, markSeen } from '../services/reminderService';
import { allReminders, markReminderFired } from '../services/studyStore';
import { listAccountSubjects } from '../services/workspaceService';
import { useDictation } from './useDictation';

/**
 * The one assistant: a study tutor who also saves notes, sets reminders, adds tasks, records exam
 * dates and opens sections, and suggests those when it notices something worth keeping. The mic in
 * the message box only turns speech into text and sends it. Ollie answers aloud only in a live talk
 * (useLive), which the student starts; there is no wake word.
 */
export const useNova = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const currentSubjectId = location.pathname.match(/^\/subject\/([^/?]+)/)?.[1] ?? null;
  const [isOpen, setIsOpen] = useState(false);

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
  const [name, setName] = useState(() => savedName());
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState<Message[]>(loadChat);
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const assistantName = name.trim() || ASSISTANT;

  useEffect(() => { saveChat(messages); }, [messages]);

  // The Settings page changes the name; follow along.
  useEffect(() => {
    const sync = () => {
      setName(savedName());
    };
    window.addEventListener('nova-settings', sync);
    return () => window.removeEventListener('nova-settings', sync);
  }, []);

  // Other screens (e.g. Weak topics) open the assistant with a question ready to send.
  useEffect(() => {
    const open = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      setIsOpen(true);
      if (message) setTyped(message);
    };
    window.addEventListener('open-tutor', open);
    return () => window.removeEventListener('open-tutor', open);
  }, []);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const accountNamesRef = useRef(accountNames);
  accountNamesRef.current = accountNames;
  const handleCommand = useCallback(async (text: string) => {
    setIsOpen(true);
    setThinking(true);
    setNotice(null);
    setMessages(m => [...m, { id: newId(), role: 'user', text }]);

    const history = messagesRef.current.map(({ role, text }) => ({ role, text }));
    const replyId = newId();
    let shown = false;
    const result: CommandResult = await streamCommand(text, assistantName, currentSubjectId, history, soFar => {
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
      failed: result.failed,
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
  }, [assistantName, currentSubjectId, navigate]);

  // Due in-app reminders pop up: from the server's inbox, and any still kept in this browser.
  useEffect(() => {
    const announce = (message: string) => {
      setNotice(`Reminder: ${message}`);
      setIsOpen(true);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`${name} reminder`, { body: message });
      }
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
    const greeting = new RegExp(`^\\s*(?:(?:hey|hi|ok|okay|hello)\\s+)?${assistantName}\\b[\\s,:.!-]*`, 'i');
    handleCommand(text.replace(greeting, '').trim() || text);
  };

  // What was said is sent like a typed message, after anything already in the box.
  const dictation = useDictation(said => send(`${typed} ${said}`), setNotice);
  const { cancel: stopDictating } = dictation;
  // The mic never stays on behind a closed panel or the settings.
  useEffect(() => { if (!isOpen) stopDictating(); }, [isOpen, stopDictating]);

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

  /** What Ollie said aloud joins the chat, to be read again. Saved here too, as Ollie may be closing. */
  const addSpoken = useCallback((answers: string[]) => {
    const next = [...messagesRef.current, ...answers.map(text => ({ id: newId(), role: 'assistant' as const, text, receipts: [] }))].slice(-40);
    saveChat(next);
    setMessages(next);
  }, []);

  const listening = dictation.state === 'listening';
  const newChat = () => { setMessages([]); setNotice(null); dictation.cancel(); };

  return {
    name, isOpen, setIsOpen,
    thinking, messages, notice, setNotice, typed, setTyped, copied, subjectName, currentSubjectId, accountNames,
    dictation, listening, send, acceptOffer, dismissOffer, copyMessage, saveChatAsNote, newChat, addSpoken,
  };
};

export type Nova = ReturnType<typeof useNova>;
