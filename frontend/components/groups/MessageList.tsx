import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '../UIComponents';
import { notify } from '../Feedback';
import type { GroupDetail } from '../../services/groupService';
import type { ChatMessage } from './chats';
import { Message, MessageHandlers } from './Message';
import { dayLabel } from './parts';

const SAME_RUN_MS = 5 * 60 * 1000;

type Handlers = { [K in Exclude<keyof MessageHandlers, 'onJump'>]: (message: ChatMessage, ...rest: Parameters<MessageHandlers[K]>) => void };

/** The conversation. It stays at the newest message unless the student has scrolled up to read. */
export const MessageList: React.FC<{ group: GroupDetail; messages: ChatMessage[]; me: string | null } & Handlers> = ({ group, messages, me, onReact, onReply, onDelete, onOpenFile, onOpenResource, onSave, onResend, onDiscard }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    const el = scroller.current;
    // Your own message is always brought into view.
    if (messages.at(-1)?.state === 'sending') pinned.current = true;
    if (el && pinned.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps -- only when one is added or removed
  useEffect(() => {
    const el = scroller.current, inner = content.current;
    if (!el || !inner) return;
    // Only scrolling up unpins; our own scrolling down (and content growing) never does.
    let lastTop = el.scrollTop;
    const onScroll = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) pinned.current = true;
      else if (el.scrollTop < lastTop - 4) pinned.current = false;
      lastTop = el.scrollTop;
    };
    // Photos finish loading, and the box shrinks when the composer grows: both need the end kept in view.
    const grow = new ResizeObserver(() => { if (pinned.current) el.scrollTop = el.scrollHeight; });
    el.addEventListener('scroll', onScroll, { passive: true });
    grow.observe(inner);
    grow.observe(el);
    return () => { el.removeEventListener('scroll', onScroll); grow.disconnect(); };
  }, []);

  const jumpTo = (id: number) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-message="${id}"]`);
    if (!el) { notify('That message is further up. Scroll up to see it.', 'info'); return; }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ip-flash');
    window.setTimeout(() => el.classList.remove('ip-flash'), 1400);
  };

  // Day headings, and runs of messages from the same person.
  const days = useMemo(() => {
    const out: { day: string; items: { message: ChatMessage; continued: boolean }[] }[] = [];
    messages.forEach((message, i) => {
      const before = messages[i - 1];
      const day = new Date(message.created_at).toDateString();
      const sameDay = before && new Date(before.created_at).toDateString() === day;
      if (!sameDay) out.push({ day: message.created_at, items: [] });
      const continued = Boolean(sameDay && before.user_id === message.user_id && new Date(message.created_at).getTime() - new Date(before.created_at).getTime() < SAME_RUN_MS);
      out[out.length - 1].items.push({ message, continued });
    });
    return out;
  }, [messages]);

  return (
    <div ref={scroller} tabIndex={0} role="log" aria-label={`Messages in ${group.name}`} onClick={() => setPicked(null)} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden rounded-t-panel focus-visible:outline-offset-[-3px]">
      <div ref={content} className="mx-auto max-w-[920px] px-3 pb-5 pt-6 lg:px-8">
        {!messages.length && <EmptyState pose="hello" title="No messages yet" note="Say hi, or share lecture slides, past papers or a quiz from your subjects" />}
        {days.map(({ day, items }) => (
          <section key={day} aria-label={dayLabel(day)} className="mt-7 first:mt-0">
            <h2 className="mb-4 text-center text-[15px] font-normal tracking-normal text-muted">{dayLabel(day)}</h2>
            {items.map(({ message, continued }) => (
              <Message
                key={message.local ? `local-${message.local}` : message.id}
                message={message}
                group={group}
                me={me}
                continued={continued}
                picked={picked === message.id}
                onPick={() => setPicked(picked === message.id ? null : message.id)}
                onReact={emoji => { setPicked(null); onReact(message, emoji); }}
                onReply={() => { setPicked(null); onReply(message); }}
                onDelete={() => onDelete(message)}
                onResend={() => onResend(message)}
                onDiscard={() => onDiscard(message)}
                onJump={jumpTo}
                onOpenFile={file => onOpenFile(message, file)}
                onOpenResource={() => onOpenResource(message)}
                onSave={(title, file) => onSave(message, title, file)}
              />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
};
