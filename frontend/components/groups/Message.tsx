import React, { useState } from 'react';
import { Download, FolderInput, LucideIcon, Reply, SmilePlus, Trash2 } from 'lucide-react';
import { cn } from '../UIComponents';
import { downloadFile, MessageMedia } from '../GroupMedia';
import { ResourceCard } from '../GroupResources';
import type { GroupAttachment, GroupDetail, GroupMessage, ReplyRef } from '../../services/groupService';
import { downloadResource } from './downloadResource';
import { Avatar, firstName, timeLabel } from './parts';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '🙏', '✅'];
const SAVEABLE = /^(application\/pdf|text\/(plain|markdown|csv))$/;

export interface MessageHandlers {
  onReact: (emoji: string) => void;
  onReply: () => void;
  onDelete: () => void;
  onJump: (id: number) => void;
  onOpenFile: (file: GroupAttachment) => void;
  onOpenResource: () => void;
  onSave: (title: string, file?: GroupAttachment) => void;
}

interface MessageProps extends MessageHandlers {
  message: GroupMessage;
  group: GroupDetail;
  me: string | null;
  /** Follows straight after another message from the same person. */
  continued: boolean;
  /** On touch screens a tap picks the message, which shows its actions. */
  picked: boolean;
  onPick: () => void;
}

const ACTION = 'grid h-10 w-10 place-items-center rounded-full text-soft hover:bg-white/10 hover:text-white focus-visible:outline-offset-[-3px] focus-visible:outline-white';

const Action: React.FC<{ label: string; icon: LucideIcon; onClick: () => void }> = ({ label, icon: Icon, onClick }) => (
  <button type="button" title={label} aria-label={label} onClick={onClick} className={ACTION}><Icon className="h-5 w-5" strokeWidth={1.75} /></button>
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
          className={cn('relative flex h-8 items-center gap-1.5 rounded-full bg-field px-2.5 text-[16px] tabular-nums before:absolute before:-inset-1 hover:bg-line', mine && 'shadow-[inset_0_0_0_2px_rgb(var(--mid))]')}>
          {emoji}{user_ids.length > 1 && <span>{user_ids.length}</span>}
        </button>
      );
    })}
  </div>
);

/** React, reply, save, download and delete, in a small tube over the message. */
const Actions: React.FC<Pick<MessageProps, 'message' | 'group' | 'picked' | 'onReact' | 'onReply' | 'onDelete' | 'onSave'> & { mine: boolean }> = ({ message, group, mine, picked, onReact, onReply, onDelete, onSave }) => {
  const [reacting, setReacting] = useState(false);
  const saveable = message.resource ? undefined : message.attachments.find(a => SAVEABLE.test(a.content_type));
  const shown = picked || reacting;
  return (
    <div
      role="group"
      aria-label="Message actions"
      onMouseLeave={() => setReacting(false)}
      onKeyDown={e => { if (e.key === 'Escape' && reacting) { e.stopPropagation(); setReacting(false); } }}
      className={cn('absolute bottom-[calc(100%-6px)] z-10 flex rounded-full bg-tube p-1 shadow-[0_0_0_3px_rgb(var(--panel))] transition-opacity duration-100 focus-within:pointer-events-auto focus-within:opacity-100', mine ? 'right-0' : 'left-0',
        shown ? 'opacity-100' : 'pointer-events-none opacity-0 [@media(hover:hover)]:group-hover/msg:pointer-events-auto [@media(hover:hover)]:group-hover/msg:opacity-100')}
    >
      {reacting ? QUICK_REACTIONS.map(emoji => (
        <button key={emoji} type="button" aria-label={`React with ${emoji}`} onClick={() => { setReacting(false); onReact(emoji); }} className={cn(ACTION, 'text-[21px]')}>{emoji}</button>
      )) : (
        <>
          <Action label="React" icon={SmilePlus} onClick={() => setReacting(true)} />
          <Action label="Reply" icon={Reply} onClick={onReply} />
          {saveable && <Action label="Save to a subject" icon={FolderInput} onClick={() => onSave(saveable.filename, saveable)} />}
          {!message.resource && message.attachments.length === 1 && <Action label="Download" icon={Download} onClick={() => downloadFile(group.id, message.attachments[0])} />}
          {mine && <Action label="Delete message" icon={Trash2} onClick={onDelete} />}
        </>
      )}
    </div>
  );
};

/** One message. Yours are solid and on the right; everyone else's are quiet and on the left. */
export const Message: React.FC<MessageProps> = props => {
  const { message, group, me, continued, picked, onPick, onJump, onOpenFile, onOpenResource, onSave, onReact } = props;
  const mine = me !== null && message.user_id === me;
  const { resource, reply_to: reply, attachments } = message;
  const text = message.body.trim() ? message.body : '';
  const side = mine ? 'bg-btn text-btntext' : 'bg-field text-ink';

  const tap = (e: React.MouseEvent) => {
    if (window.matchMedia('(hover: none)').matches && !(e.target as HTMLElement).closest('button, a, input')) { e.stopPropagation(); onPick(); }
  };
  const download = !resource ? undefined
    : resource.kind !== 'document' ? () => downloadResource(resource)
    : attachments[0] ? () => downloadFile(group.id, attachments[0]) : undefined;

  return (
    <div data-message={message.id} className={cn('flex gap-3 rounded-card', mine && 'justify-end', continued ? 'mt-1' : 'mt-6 first:mt-0')}>
      {!mine && (continued ? <span className="w-9 shrink-0 lg:w-10" /> : <Avatar name={message.author} className="h-9 w-9 lg:h-10 lg:w-10" />)}
      <div className={cn('flex min-w-0 max-w-[82%] flex-col gap-1.5 lg:max-w-[70%]', mine ? 'items-end' : 'items-start')}>
        {!continued && <p className="flex max-w-full gap-2 px-1 text-[15px] leading-tight text-muted">{!mine && <span className="truncate font-medium text-ink">{message.author}</span>}<time dateTime={message.created_at} className="shrink-0 tabular-nums">{timeLabel(message.created_at)}</time></p>}
        <div onClick={tap} className={cn('group/msg relative flex max-w-full flex-col gap-1.5', mine ? 'items-end' : 'items-start')} title={continued ? timeLabel(message.created_at) : undefined}>
          <Actions {...props} mine={mine} />
          {reply && !text && <Quote reply={reply} onJump={() => onJump(reply.id)} className={cn('rounded-[24px] px-4 py-2.5', side)} />}
          {resource && <ResourceCard resource={resource} onOpen={onOpenResource} onSave={() => onSave(resource.title)} onDownload={download} />}
          {attachments.length > 0 && resource?.kind !== 'document' && <MessageMedia groupId={group.id} files={attachments} onOpen={onOpenFile} />}
          {text && (
            <div className={cn('max-w-full rounded-[24px] px-4 py-2.5', side)}>
              {reply && <Quote reply={reply} onJump={() => onJump(reply.id)} className={cn('mb-2 border-b pb-2', mine ? 'border-btntext/20' : 'border-ink/10')} />}
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
            </div>
          )}
        </div>
        {message.reactions?.length ? <Reactions message={message} group={group} me={me} onReact={onReact} /> : null}
      </div>
    </div>
  );
};
