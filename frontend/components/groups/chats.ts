import { useSyncExternalStore } from 'react';
import { ApiError } from '../../services/apiClient';
import * as groups from '../../services/groupService';
import type { GroupDetail, GroupMessage } from '../../services/groupService';
import { owner } from '../../services/remembered';
import { keepFileUrl, dropFileUrl } from '../GroupMedia';
import { notify } from '../Feedback';
import { messageOf } from './parts';

// Every chat opened since the page loaded, so going back to one shows it at once, and messages
// keep sending while the student looks at something else. Only in memory: a chat is other
// students' words too, so none of it is written to the browser.

/** A message as the chat shows it: `local` and `state` are only on ones written here. */
export interface ChatMessage extends GroupMessage {
  /** Stays the same once the server has given the message its number, so it doesn't redraw. */
  local?: number;
  state?: 'sending' | 'failed';
  /** Why it wasn't sent. */
  why?: string;
}

interface Outgoing { message: ChatMessage; files: File[]; replyTo?: number }
interface Chat { group: GroupDetail | null; messages: ChatMessage[]; outbox: Outgoing[] }

const NOTHING: Chat = { group: null, messages: [], outbox: [] };
/** Groups read ahead, so the first switch is quick as well. */
const AHEAD = 6;

let whose = '';
let chats = new Map<string, Chat>();
const listeners = new Set<() => void>();
/** How many parts of the page are showing each group. */
const showing = new Map<string, number>();
const sendingIn = new Set<string>();
const reading = new Map<string, Promise<void>>();

const peek = (id: string): Chat => (whose === owner() ? chats.get(id) : undefined) ?? NOTHING;

const update = (id: string, change: (chat: Chat) => Partial<Chat>) => {
  if (whose !== owner()) { whose = owner(); chats = new Map(); reading.clear(); }
  const before = peek(id);
  chats.set(id, { ...before, ...change(before) });
  listeners.forEach(tell => tell());
};

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useChat = (id: string | undefined): Chat => useSyncExternalStore(subscribe, () => (id ? peek(id) : NOTHING));

export const showChat = (id: string) => {
  showing.set(id, (showing.get(id) ?? 0) + 1);
  return () => { showing.set(id, (showing.get(id) ?? 1) - 1); };
};

/** The real message takes over from the one shown while it was sent, with the same pictures. */
const settle = (sent: GroupMessage, from: Outgoing): ChatMessage => {
  const left = [...from.message.attachments];
  sent.attachments.forEach(file => {
    const i = left.findIndex(l => l.size_bytes === file.size_bytes && l.content_type.split(';')[0] === file.content_type.split(';')[0]);
    if (i >= 0) keepFileUrl(file.id, left.splice(i, 1)[0].id);
  });
  return { ...sent, local: from.message.local };
};

/** Adds messages the server sent. One of them may be a message still marked as sending here. */
const receive = (id: string, fresh: GroupMessage[]) => update(id, chat => {
  let { outbox } = chat;
  const added = fresh.filter(f => !chat.messages.some(m => m.id === f.id)).map((message): ChatMessage => {
    const first = outbox.find(o => o.message.state === 'sending');
    const same = first && first.message.user_id === message.user_id && first.message.body.trim() === message.body.trim() && first.files.length === message.attachments.length && !message.resource;
    if (!same) return message;
    outbox = outbox.filter(o => o !== first);
    return settle(message, first);
  });
  return added.length ? { messages: [...chat.messages, ...added].sort((a, b) => a.id - b.id), outbox } : {};
});
export const addMessage = (id: string, message: GroupMessage) => receive(id, [message]);

export const setGroup = (id: string, group: GroupDetail) => update(id, () => ({ group }));
export const changeMessages = (id: string, change: (message: ChatMessage) => ChatMessage) => update(id, chat => ({ messages: chat.messages.map(change) }));
export const dropMessage = (id: string, message: number) => update(id, chat => ({ messages: chat.messages.filter(m => m.id !== message) }));
export const forgetChat = (id: string) => { chats.delete(id); listeners.forEach(tell => tell()); };

/** Reads the group and its latest messages again. What is already known stays on screen meanwhile. */
export const readChat = (id: string): Promise<void> => {
  const under = whose === owner() ? reading.get(id) : undefined;
  if (under) return under;
  const asker = owner();
  const work = (async () => {
    const newestBefore = peek(id).messages.at(-1)?.id ?? 0;
    try {
      const [group, latest] = await Promise.all([groups.getGroup(id), groups.listMessages(id)]);
      if (asker !== owner()) return;
      // What was deleted elsewhere goes; what arrived while this was being read stays.
      const kept = new Map(peek(id).messages.map(m => [m.id, m]));
      const newest = Math.max(newestBefore, latest.at(-1)?.id ?? 0);
      update(id, chat => ({ group, messages: [
        ...latest.filter(m => kept.has(m.id)).map(m => ({ ...m, local: kept.get(m.id)!.local })),
        ...chat.messages.filter(m => m.id > newest),
      ] }));
      receive(id, latest);
    } catch (error) {
      // Removed from the group, or it is gone: nothing of it may stay.
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) forgetChat(id);
      throw error;
    }
  })().finally(() => { if (reading.get(id) === work) reading.delete(id); });
  reading.set(id, work);
  return work;
};

/** Messages after the newest one here. */
export const readNew = async (id: string) => {
  const fresh = await groups.listMessages(id, peek(id).messages.at(-1)?.id ?? 0).catch(() => []);
  if (fresh.length) receive(id, fresh);
};

/** Quietly reads the other groups, one after another. */
export const readAhead = async (ids: string[], stopped: () => boolean) => {
  for (const id of ids.slice(0, AHEAD)) {
    if (stopped()) return;
    if (!peek(id).group) await readChat(id).catch(() => { /* opening it says what is wrong */ });
  }
};

const mark = (id: string, local: number, state: 'sending' | 'failed', why?: string) => update(id, chat => ({ outbox: chat.outbox.map(o => (o.message.local === local ? { ...o, message: { ...o.message, state, why } } : o)) }));

/** Sends what is waiting in this group, in the order it was written. */
const deliver = async (id: string) => {
  if (sendingIn.has(id)) return;
  sendingIn.add(id);
  const sender = owner();
  try {
    for (;;) {
      // Signed out meanwhile: nothing may go out under someone else's name.
      const next = sender === owner() ? peek(id).outbox.find(o => o.message.state === 'sending') : undefined;
      if (!next) break;
      const { message, files, replyTo } = next;
      try {
        const sent = files.length ? await groups.postFiles(id, files, message.body, replyTo) : await groups.postMessage(id, message.body, replyTo);
        if (sender !== owner()) break;
        // The live connection may have brought it already.
        update(id, chat => {
          const waiting = chat.outbox.find(o => o.message.local === message.local);
          if (!waiting) return {};
          const others = chat.messages.filter(m => m.id !== sent.id);
          return { outbox: chat.outbox.filter(o => o !== waiting), messages: [...others, settle(sent, waiting)].sort((a, b) => a.id - b.id) };
        });
      } catch (error) {
        if (sender !== owner()) break;
        mark(id, message.local!, 'failed', messageOf(error));
        if (!showing.get(id)) notify(`Your message in ${peek(id).group?.name ?? 'your group'} wasn't sent. ${messageOf(error)}`, 'error');
      }
    }
  } finally { sendingIn.delete(id); }
};

let count = 0;
/** Shows the message at once and sends it in the background. */
export const sendMessage = (id: string, me: string | null, body: string, files: File[], replyTo?: GroupMessage | null) => {
  const local = ++count;
  const attachments = files.map((file, i) => {
    const key = `local-${local}-${i}`;
    keepFileUrl(key, file);
    return { id: key, filename: file.name, content_type: file.type || 'application/octet-stream', size_bytes: file.size };
  });
  const message: ChatMessage = {
    id: -local, local, state: 'sending', user_id: me ?? '', author: 'You', body, created_at: new Date().toISOString(), attachments, resource: null, reactions: [],
    reply_to: replyTo ? { id: replyTo.id, author: replyTo.author, excerpt: replyTo.body || replyTo.resource?.title || replyTo.attachments[0]?.filename || 'Message' } : null,
  };
  update(id, chat => ({ outbox: [...chat.outbox, { message, files, replyTo: replyTo?.id }] }));
  void deliver(id);
};
export const sendAgain = (id: string, local: number) => { mark(id, local, 'sending'); void deliver(id); };
export const dropUnsent = (id: string, local: number) => {
  peek(id).outbox.find(o => o.message.local === local)?.message.attachments.forEach(file => dropFileUrl(file.id));
  update(id, chat => ({ outbox: chat.outbox.filter(o => o.message.local !== local) }));
};

// Closing the tab would lose what is still on its way.
window.addEventListener('beforeunload', event => {
  if (whose === owner() && [...chats.values()].some(chat => chat.outbox.some(o => o.message.state === 'sending'))) event.preventDefault();
});
