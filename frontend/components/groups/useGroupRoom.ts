import { useEffect, useMemo, useState } from 'react';
import * as groups from '../../services/groupService';
import type { GroupDetail, GroupMessage, Reaction } from '../../services/groupService';
import { useGroupLive } from '../../hooks/useGroupLive';
import { notify } from '../Feedback';
import { addMessage, changeMessages, dropMessage, dropUnsent, forgetChat, readChat, readNew, sendAgain, sendMessage, setGroup, showChat, useChat } from './chats';
import { messageOf } from './parts';

const POLL_MS = 4000;

/** The open group: its details, its messages kept up to date, and everything you can do to them. */
export const useGroupRoom = (groupId: string | undefined, me: string | null, onChanged: () => void) => {
  const chat = useChat(groupId);
  const { group } = chat;
  const messages = useMemo(() => [...chat.messages, ...chat.outbox.map(o => o.message)], [chat.messages, chat.outbox]);
  const [failed, setFailed] = useState<{ id: string; why: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const live = useGroupLive(group?.id);

  useEffect(() => {
    setFailed(null);
    if (!groupId) return;
    let gone = false;
    readChat(groupId).catch(error => { if (!gone) setFailed({ id: groupId, why: messageOf(error) }); });
    const hide = showChat(groupId);
    return () => { gone = true; hide(); };
  }, [groupId, attempt]);

  // New messages arrive straight away over the live connection; if it drops, check every few seconds.
  const open = Boolean(group);
  useEffect(() => {
    if (!groupId || !open || live.connected) return;
    const timer = window.setInterval(() => { if (!document.hidden) void readNew(groupId); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [groupId, open, live.connected]);
  useEffect(() => {
    if (!groupId || !open) return;
    // Catch up on anything sent while the connection was down.
    if (live.connected) void readNew(groupId);
    return live.subscribe(event => {
      if (event.type === 'new_messages') void readNew(groupId);
      if (event.type === 'message_deleted') dropMessage(groupId, event.id as number);
      if (event.type === 'reactions') changeMessages(groupId, m => (m.id === event.message_id ? { ...m, reactions: event.reactions as Reaction[] } : m));
      // A voice note was written out: show the text under it.
      if (event.type === 'transcript') {
        changeMessages(groupId, m => (m.attachments.some(a => a.id === event.attachment_id)
          ? { ...m, attachments: m.attachments.map(a => (a.id === event.attachment_id ? { ...a, transcript: event.text as string | null, transcript_status: event.status as 'done' | 'failed' } : a)) }
          : m));
      }
    });
  }, [groupId, open, live.connected, live.subscribe]);

  /** Runs an action and says what went wrong if it fails. */
  const attemptTo = async (action: () => Promise<void>) => {
    try { await action(); return true; } catch (error) { notify(messageOf(error), 'error'); return false; }
  };

  /** For actions that answer with the group as it now is. */
  const change = async (action: (id: string) => Promise<GroupDetail>) => {
    if (!group) return;
    setBusy(true);
    await attemptTo(async () => { setGroup(group.id, await action(group.id)); onChanged(); });
    setBusy(false);
  };

  const send = (text: string, files: File[], replyTo?: GroupMessage | null) => { if (group) sendMessage(group.id, me, text, files, replyTo); };
  const resend = (local: number) => { if (group) sendAgain(group.id, local); };
  const discard = (local: number) => { if (group) dropUnsent(group.id, local); };

  const share = (item: groups.Shareable, comment: string) => attemptTo(async () => {
    if (!group) return;
    addMessage(group.id, await groups.shareResource(group.id, item.kind, item.id, comment));
    notify(`Shared ${item.title}`, 'success');
  });

  const remove = (id: number) => attemptTo(async () => {
    if (!group) return;
    await groups.deleteMessage(group.id, id);
    dropMessage(group.id, id);
  });

  const react = (message: GroupMessage, emoji: string) => attemptTo(async () => {
    if (!group || !me) return;
    // Show it at once; the server's answer (and everyone else's screen) follows.
    changeMessages(group.id, m => {
      if (m.id !== message.id) return m;
      const list = (m.reactions ?? []).map(r => ({ ...r, user_ids: [...r.user_ids] }));
      const existing = list.find(r => r.emoji === emoji);
      if (existing?.user_ids.includes(me)) existing.user_ids = existing.user_ids.filter(id => id !== me);
      else if (existing) existing.user_ids.push(me);
      else list.push({ emoji, user_ids: [me] });
      return { ...m, reactions: list.filter(r => r.user_ids.length) };
    });
    const reactions = await groups.react(group.id, message.id, emoji);
    changeMessages(group.id, m => (m.id === message.id ? { ...m, reactions } : m));
  });

  const leave = () => attemptTo(async () => {
    if (!group) return;
    await groups.leaveGroup(group.id);
    forgetChat(group.id);
    onChanged();
  });

  // A chat that is already here stays readable when reading it again fails.
  const problem = failed && failed.id === groupId && !group ? failed.why : null;
  return { group, messages, live, problem, busy, retry: () => setAttempt(n => n + 1), change, send, resend, discard, share, remove, react, leave };
};

export type GroupRoom = ReturnType<typeof useGroupRoom>;
