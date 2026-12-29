import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, BookOpen, ImagePlus, LucideIcon, Mic, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { Button, IconButton, Textarea } from '../UIComponents';
import { notify } from '../Feedback';
import { formatSize, KIND, mediaKind } from '../GroupMedia';
import type { GroupMessage } from '../../services/groupService';
import { clock, MAX_VOICE_SECONDS, useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { MAX_BYTES, Pending } from './usePendingFiles';

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.zip';
const TALLEST = 144;

const PendingFile: React.FC<{ item: Pending; onRemove: () => void }> = ({ item, onRemove }) => {
  const kind = mediaKind(item.file.type, item.file.name);
  const Icon = KIND[kind].icon;
  return (
    <li className="animate-in flex h-16 max-w-60 shrink-0 items-center gap-3 rounded-card bg-panel pl-2 pr-1">
      {item.preview && kind === 'image' ? <img src={item.preview} alt="" className="h-12 w-12 shrink-0 rounded-[12px] object-cover" />
        : item.preview ? <video src={item.preview} muted className="h-12 w-16 shrink-0 rounded-[12px] object-cover" />
        : <Icon className="ml-2 h-5 w-5 shrink-0" strokeWidth={1.75} />}
      <span className="min-w-0 flex-1 text-[15px] leading-tight">
        <span className="block truncate">{item.file.name}</span>
        <span className="text-muted">{formatSize(item.file.size)}</span>
      </span>
      <IconButton size="sm" icon={X} label={`Remove ${item.file.name}`} onClick={onRemove} />
    </li>
  );
};

const AddMenu: React.FC<{ items: { label: string; icon: LucideIcon; run: () => void }[]; disabled: boolean }> = ({ items, disabled }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); box.current?.querySelector('button')?.focus(); }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !open) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length].focus();
  };
  return (
    <div ref={box} className="relative" onKeyDown={onKey}>
      <IconButton icon={Plus} label="Add to your message" disabled={disabled} aria-haspopup="menu" aria-expanded={open} className="text-ink hover:bg-line" onClick={() => setOpen(!open)} />
      {open && (
        <div role="menu" aria-label="Add to your message" className="animate-in absolute bottom-full left-0 z-20 mb-3 grid w-72 gap-1 rounded-[32px] bg-tube p-2 text-white shadow-[0_0_0_4px_rgb(var(--panel))]">
          {items.map(({ label, icon: Icon, run }) => (
            <button key={label} type="button" role="menuitem" onClick={() => { setOpen(false); run(); }} className="flex h-12 items-center gap-3.5 rounded-full px-4 text-left hover:bg-white/10 focus-visible:outline-offset-[-3px] focus-visible:outline-white">
              <Icon className="h-5 w-5 text-soft" strokeWidth={1.75} />{label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface ComposerProps {
  groupName: string;
  me: string | null;
  replyTo: GroupMessage | null;
  onCancelReply: () => void;
  files: { pending: Pending[]; add: (files: FileList | File[]) => void; remove: (id: string) => void; clear: () => void };
  /** Resolves true once sent. */
  onSend: (text: string, files: File[]) => Promise<boolean>;
  onShare: () => void;
  onTyping: () => void;
  input: React.RefObject<HTMLTextAreaElement | null>;
}

export const Composer: React.FC<ComposerProps> = ({ groupName, me, replyTo, onCancelReply, files, onSend, onShare, onTyping, input }) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const { pending } = files;
  const empty = !draft.trim() && pending.length === 0;

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, TALLEST)}px`;
  }, [draft, input]);

  const send = async () => {
    if (sending || empty) return;
    setSending(true);
    if (await onSend(draft.trim(), pending.map(p => p.file))) {
      setDraft('');
      onCancelReply();
      files.clear();
      input.current?.focus();
    }
    setSending(false);
  };

  // Voice notes: record in the browser, then send like any other file.
  const recorder = useVoiceRecorder(useCallback((message: string) => notify(message, 'error'), []));
  const sendVoice = async () => {
    const file = await recorder.stop();
    if (!file) { notify('Nothing was recorded.', 'info'); return; }
    if (file.size > MAX_BYTES) { notify('That voice note is over 10 MB.', 'error'); return; }
    setSending(true);
    if (await onSend('', [file])) onCancelReply();
    setSending(false);
  };

  const pick = (accept: string) => {
    if (!picker.current) return;
    picker.current.accept = accept;
    picker.current.click();
  };

  return (
    <div className="shrink-0 px-2 pb-2 lg:px-4 lg:pb-4">
      <div className="rounded-[32px] bg-field transition-shadow focus-within:shadow-[0_0_0_3px_rgb(var(--here))]">
        {replyTo && (
          <div className="flex items-center gap-3 pl-5 pr-2 pt-2">
            <p className="min-w-0 flex-1 truncate text-[16px] text-muted">
              <span className="font-medium text-ink">Replying to {replyTo.user_id === me ? 'yourself' : replyTo.author}</span>{' '}
              {replyTo.body || replyTo.resource?.title || replyTo.attachments[0]?.filename || 'Message'}
            </p>
            <IconButton size="sm" icon={X} label="Cancel reply" className="hover:bg-line" onClick={onCancelReply} />
          </div>
        )}
        {pending.length > 0 && <ul aria-label="Files to send" className="flex gap-2 overflow-x-auto px-3 pt-3">{pending.map(item => <PendingFile key={item.id} item={item} onRemove={() => files.remove(item.id)} />)}</ul>}

        {recorder.state === 'recording' ? (
          <div className="flex h-[60px] items-center gap-2 rounded-full bg-tube p-1.5 text-white">
            <span role="status" className="sr-only">Recording a voice note</span>
            <IconButton icon={Trash2} label="Discard voice note" className="text-soft hover:bg-white/10 hover:text-white focus-visible:outline-white" onClick={recorder.cancel} />
            <span className="tabular-nums">{clock(recorder.seconds)}</span>
            <span className="flex h-10 min-w-0 flex-1 items-center justify-end gap-1 overflow-hidden px-1" aria-hidden="true">
              {recorder.levels.map((level, i) => <span key={i} className="w-1 shrink-0 rounded-full bg-here" style={{ height: `${Math.max(4, level * 36)}px` }} />)}
            </span>
            <span className="hidden px-2 text-[15px] text-soft sm:inline">Up to {MAX_VOICE_SECONDS / 60} minutes</span>
            <Button variant="onTube" aria-label="Send voice note" onClick={sendVoice}>Send</Button>
          </div>
        ) : (
          <div className="flex items-end p-1.5">
            <AddMenu disabled={sending} items={[
              { label: 'Share from your subjects', icon: BookOpen, run: onShare },
              { label: 'Attach files', icon: Paperclip, run: () => pick(ACCEPT) },
              { label: 'Attach photo or video', icon: ImagePlus, run: () => pick('image/*,video/*') },
              { label: 'Record a voice note', icon: Mic, run: recorder.start },
            ]} />
            <Textarea
              ref={input}
              value={draft}
              onChange={e => { setDraft(e.target.value); onTyping(); }}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
                if (e.key === 'Escape' && replyTo) onCancelReply();
              }}
              onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); files.add(e.clipboardData.files); } }}
              rows={1}
              maxLength={2000}
              placeholder={pending.length ? 'Add a caption' : 'Message the group'}
              aria-label={`Message ${groupName}`}
              className="min-h-12 flex-1 resize-none rounded-none bg-transparent px-2 py-[11px] focus:shadow-none"
            />
            {empty && !sending
              ? <IconButton icon={Mic} label="Record voice note" className="text-ink hover:bg-line" onClick={recorder.start} />
              : <Button size="icon" aria-label="Send" title="Send" isLoading={sending} onClick={send} className="disabled:opacity-100">{!sending && <ArrowUp className="h-5 w-5" strokeWidth={2} />}</Button>}
          </div>
        )}
      </div>
      <input ref={picker} type="file" multiple accept={ACCEPT} className="hidden" aria-label="Files to attach" onChange={e => { if (e.target.files) files.add(e.target.files); e.target.value = ''; }} />
    </div>
  );
};
