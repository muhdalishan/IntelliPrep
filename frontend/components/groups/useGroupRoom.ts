import { useCallback, useEffect, useRef, useState } from 'react';
import * as groups from '../../services/groupService';
import type { GroupDetail, GroupMessage, Reaction } from '../../services/groupService';
import { useGroupLive } from '../../hooks/useGroupLive';
import { notify } from '../Feedback';
import { messageOf } from './parts';

const POLL_MS = 4000;

/** The open group: its details, its messages kept up to date, and everything you can do to them. */
export const useGroupRoom = (groupId: string | undefined, me: string | null, onChanged: () => void) => {
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const live = useGroupLive(group?.id);

  useEffect(() => {
    setProblem(null);
    if (!groupId) { setGroup(null); setMessages([]); return; }
    let gone = false;
    (async () => {
      try {
        const detail = await groups.getGroup(groupId);
        const recent = await groups.listMessages(groupId).catch(() => []);
        if (gone) return;
        setGroup(detail);
        setMessages(recent);
      } catch (error) {
        if (gone) return;
        setGroup(null);
        setProblem(messageOf(error));
      }
    })();
    return () => { gone = true; };
  }, [groupId, attempt]);

  const add = (message: GroupMessage) => setMessages(current => (current.some(m => m.id === message.id) ? current : [...current, message]));

  // New messages arrive straight away over the live connection; if it drops, check every few seconds.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const fetchNew = useCallback(async (id: string) => {
    const lastId = messagesRef.current.at(-1)?.id ?? 0;
    const fresh = await groups.listMessages(id, lastId).catch(() => []);
    if (fresh.length) setMessages(current => [...current, ...fresh.filter(f => !current.some(c => c.id === f.id))]);
  }, []);
  useEffect(() => {
    if (!group || live.connected) return;
    const timer = window.setInterval(() => { if (!document.hidden) fetchNew(group.id); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [group, live.connected, fetchNew]);
  useEffect(() => {
    if (!group) return;
    // Catch up on anything sent while the connection was down.
    if (live.connected) fetchNew(group.id);
    return live.subscribe(event => {
      if (event.type === 'new_messages') fetchNew(group.id);
      if (event.type === 'message_deleted') setMessages(current => current.filter(m => m.id !== event.id));
      if (event.type === 'reactions') {
        setMessages(current => current.map(m => (m.id === event.message_id ? { ...m, reactions: event.reactions as Reaction[] } : m)));
      }
      if (event.type === 'transcript') {
        // A voice note was written out: show the text under it.
        setMessages(current => current.map(m => (m.attachments.some(a => a.id === event.attachment_id)
          ? { ...m, attachments: m.attachments.map(a => (a.id === event.attachment_id ? { ...a, transcript: event.text as string | null, transcript_status: event.status as 'done' | 'failed' } : a)) }
          : m)));
      }
    });
  }, [group, live.connected, live.subscribe, fetchNew]);

  /** Runs an action and says what went wrong if it fails. */
  const attemptTo = async (action: () => Promise<void>) => {
    try { await action(); return true; } catch (error) { notify(messageOf(error), 'error'); return false; }
  };

  /** For actions that answer with the group as it now is. */
  const change = async (action: (id: string) => Promise<GroupDetail>) => {
    if (!group) return;
    setBusy(true);
    await attemptTo(async () => { setGroup(await action(group.id)); onChanged(); });
    setBusy(false);
  };

  const send = (text: string, files: File[], replyTo?: number) => attemptTo(async () => {
    if (!group) return;
    add(files.length ? await groups.postFiles(group.id, files, text, replyTo) : await groups.postMessage(group.id, text, replyTo));
  });

  const share = (item: groups.Shareable, comment: string) => attemptTo(async () => {
    if (!group) return;
    add(await groups.shareResource(group.id, item.kind, item.id, comment));
    notify(`Shared ${item.title}`, 'success');
  });

  const remove = (id: number) => attemptTo(async () => {
    if (!group) return;
    await groups.deleteMessage(group.id, id);
    setMessages(current => current.filter(m => m.id !== id));
  });

  const react = (message: GroupMessage, emoji: string) => attemptTo(async () => {
    if (!group || !me) return;
    // Show it at once; the server's answer (and everyone else's screen) follows.
    setMessages(current => current.map(m => {
      if (m.id !== message.id) return m;
      const list = (m.reactions ?? []).map(r => ({ ...r, user_ids: [...r.user_ids] }));
      const existing = list.find(r => r.emoji === emoji);
      if (existing?.user_ids.includes(me)) existing.user_ids = existing.user_ids.filter(id => id !== me);
      else if (existing) existing.user_ids.push(me);
      else list.push({ emoji, user_ids: [me] });
      return { ...m, reactions: list.filter(r => r.user_ids.length) };
    }));
    const reactions = await groups.react(group.id, message.id, emoji);
    setMessages(current => current.map(m => (m.id === message.id ? { ...m, reactions } : m)));
  });

  const leave = () => attemptTo(async () => {
    if (!group) return;
    await groups.leaveGroup(group.id);
    onChanged();
  });

  return { group, messages, live, problem, busy, retry: () => setAttempt(n => n + 1), change, send, share, remove, react, leave };
};

export type GroupRoom = ReturnType<typeof useGroupRoom>;
