import React, { useState } from 'react';
import { Download, FolderInput, LucideIcon, Reply, SmilePlus, Trash2 } from 'lucide-react';
import { RowMenu, RowMenuItem } from '../RowMenu';
import { cn } from '../UIComponents';
import { downloadFile, MessageMedia } from '../GroupMedia';
import { ResourceCard } from '../GroupResources';
import type { ChatMessage } from './chats';
import type { GroupAttachment, GroupDetail, ReplyRef } from '../../services/groupService';
import { downloadResource } from './downloadResource';
import { Avatar, firstName, timeLabel } from './parts';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '🙏', '✅'];
const SAVEABLE = /^(application\/pdf|text\/(plain|markdown|csv))$/;

export interface MessageHandlers {
  onReact: (emoji: string) => void;
  onReply: () => void;
  onDelete: () => void;
  onResend: () => void;
  onDiscard: () => void;
  onJump: (id: number) => void;
  onOpenFile: (file: GroupAttachment) => void;
  onOpenResource: () => void;
  onSave: (title: string, file?: GroupAttachment) => void;
}

interface MessageProps extends MessageHandlers {
  message: ChatMessage;
  group: GroupDetail;
  me: string | null;
  /** Follows straight after another message from the same person. */
  continued: boolean;
  /** On touch screens a tap picks the message, which shows its actions. */
  picked: boolean;
  onPick: () => void;
}

const ACTION = 'grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-wash hover:text-ink focus-visible:outline-offset-[-2px]';

const Action: React.FC<{ label: string; icon: LucideIcon; onClick: () => void }> = ({ label, icon: Icon, onClick }) => (
  <button type="button" title={label} aria-label={label} onClick={onClick} className={ACTION}><Icon className="h-[18px] w-[18px]" strokeWidth={1.75} /></button>
);

const Quote: React.FC<{ reply: ReplyRef; onJump: () => void; className?: string }> = ({ reply, onJump, className }) => (
  <button type="button" onClick={onJump} aria-label={`Go to the message from ${reply.author || 'someone'}`} className={cn('block w-full text-left text-[15px] leading-snug', className)}>
    <span className="block font-medium">{reply.author || 'Message'}</span>
    <span className="line-clamp-2 opacity-80 [overflow-wrap:anywhere]">{reply.excerpt}</span>
  </button>
);

const Reactions: React.FC<Pick<MessageProps, 'message' | 'group' | 'me' | 'onReact'>> = ({ message, group, me, onReact }) => (
  <div className="flex flex-wrap gap-1.5">
    {message.reactions!.map(({ emoji, user_ids }) => {
      const mine = me !== null && user_ids.includes(me);
      const names = user_ids.map(id => (id === me ? 'You' : firstName(group.members.find(m => m.user_id === id)?.full_name || 'Someone'))).join(', ');
      return (
        <button key={emoji} type="button" title={names} aria-pressed={mine} aria-label={`${emoji} from ${names}`} onClick={() => onReact(emoji)}
          className={cn('relative flex h-7 items-center gap-1.5 rounded-full bg-wash px-2.5 text-[15px] tabular-nums before:absolute before:-inset-1 hover:bg-hollow/25', mine && 'shadow-[inset_0_0_0_1px_rgb(var(--hollow))]')}>
          {emoji}{user_ids.length > 1 && <span>{user_ids.length}</span>}
        </button>
      );
    })}
  </div>
);

/** React and reply over the message; saving, downloading and deleting are in the menu beside them. */
const Actions: React.FC<Pick<MessageProps, 'message' | 'group' | 'picked' | 'onReact' | 'onReply' | 'onDelete' | 'onSave'> & { mine: boolean }> = ({ message, group, mine, picked, onReact, onReply, onDelete, onSave }) => {
  const [reacting, setReacting] = useState(false);
  const saveable = message.resource ? undefined : message.attachments.find(a => SAVEABLE.test(a.content_type));
  const only = !message.resource && message.attachments.length === 1 ? message.attachments[0] : undefined;
  const more: RowMenuItem[] = [
    ...(saveable ? [{ label: 'Save to a subject', icon: FolderInput, onSelect: () => onSave(saveable.filename, saveable) }] : []),
    ...(only ? [{ label: 'Download', icon: Download, onSelect: () => void downloadFile(group.id, only) }] : []),
    ...(mine ? [{ label: 'Delete message', icon: Trash2, danger: true, onSelect: onDelete }] : []),
  ];
  const shown = picked || reacting;
  return (
    <div
      role="group"
      aria-label="Message actions"
      onMouseLeave={() => setReacting(false)}
      onKeyDown={e => { if (e.key === 'Escape' && reacting) { e.stopPropagation(); setReacting(false); } }}
      className={cn('absolute bottom-[calc(100%-6px)] z-10 flex rounded-full bg-panel p-0.5 shadow-[0_2px_10px_rgba(0,0,0,.18)] dark:bg-field transition-opacity duration-100 focus-within:pointer-events-auto focus-within:opacity-100', mine ? 'right-0' : 'left-0',
        shown ? 'opacity-100' : 'pointer-events-none opacity-0 [@media(hover:hover)]:group-hover/msg:pointer-events-auto [@media(hover:hover)]:group-hover/msg:opacity-100')}
    >
      {reacting ? QUICK_REACTIONS.map(emoji => (
        <button key={emoji} type="button" aria-label={`React with ${emoji}`} onClick={() => { setReacting(false); onReact(emoji); }} className={cn(ACTION, 'text-[19px]')}>{emoji}</button>
      )) : (
        <>
          <Action label="React" icon={SmilePlus} onClick={() => setReacting(true)} />
          <Action label="Reply" icon={Reply} onClick={onReply} />
          {more.length > 0 && <RowMenu label="More message actions" items={more} align={mine ? 'right' : 'left'} />}
        </>
      )}
    </div>
  );
};

/** One message. Yours are solid and on the right; everyone else's are quiet and on the left. */
export const Message: React.FC<MessageProps> = props => {
  const { message, group, me, continued, onPick, onJump, onOpenFile, onOpenResource, onSave, onReact, onResend, onDiscard } = props;
  const mine = Boolean(message.state) || (me !== null && message.user_id === me);
  const { resource, reply_to: reply, attachments } = message;
  const text = message.body.trim() ? message.body : '';
  const side = mine ? 'bg-btn text-btntext' : 'bg-wash text-ink';

  const tap = (e: React.MouseEvent) => {
    if (window.matchMedia('(hover: none)').matches && !(e.target as HTMLElement).closest('button, a, input')) { e.stopPropagation(); onPick(); }
  };
  const download = !resource ? undefined
    : resource.kind !== 'document' ? () => downloadResource(resource)
    : attachments[0] ? () => downloadFile(group.id, attachments[0]) : undefined;

  return (
    <div data-message={message.id} className={cn('flex gap-3 rounded-card', mine && 'justify-end', continued ? 'mt-1' : 'mt-5 first:mt-0')}>
      {!mine && (continued ? <span className="w-8 shrink-0" /> : <Avatar name={message.author} className="h-8 w-8 text-[13px]" />)}
      <div className={cn('flex min-w-0 max-w-[82%] flex-col gap-1.5 lg:max-w-[70%]', mine ? 'items-end' : 'items-start')}>
        {!continued && <p className="flex max-w-full gap-2 px-1 text-[15px] leading-tight text-muted">{!mine && <span className="truncate font-medium text-ink">{message.author}</span>}<time dateTime={message.created_at} className="shrink-0 tabular-nums">{timeLabel(message.created_at)}</time></p>}
        <div onClick={tap} className={cn('group/msg relative flex max-w-full flex-col gap-1.5', mine ? 'items-end' : 'items-start')} title={continued ? timeLabel(message.created_at) : undefined}>
          {!message.state && <Actions {...props} mine={mine} />}
          {reply && !text && <Quote reply={reply} onJump={() => onJump(reply.id)} className={cn('rounded-panel px-3.5 py-2', side)} />}
          {resource && <ResourceCard resource={resource} onOpen={onOpenResource} onSave={() => onSave(resource.title)} onDownload={download} />}
          {attachments.length > 0 && resource?.kind !== 'document' && <MessageMedia groupId={group.id} files={attachments} onOpen={onOpenFile} />}
          {text && (
            <div className={cn('max-w-full rounded-panel px-3.5 py-2', side)}>
              {reply && <Quote reply={reply} onJump={() => onJump(reply.id)} className={cn('mb-2 border-b pb-2', mine ? 'border-btntext/20' : 'border-ink/10')} />}
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
            </div>
          )}
        </div>
        {message.state === 'sending' && <p className="px-1 text-[13px] leading-tight text-muted">Sending</p>}
        {message.state === 'failed' && (
          <p role="alert" className="flex flex-wrap items-center justify-end gap-x-3 px-1 text-[15px] text-danger"><span>Not sent. {message.why}</span>
            <button type="button" onClick={onResend} className="min-h-9 font-medium text-ink hover:underline">Try again</button>
            <button type="button" onClick={onDiscard} className="min-h-9 text-muted hover:text-ink">Delete</button>
          </p>
        )}
        {message.reactions?.length ? <Reactions message={message} group={group} me={me} onReact={onReact} /> : null}
      </div>
    </div>
  );
};
