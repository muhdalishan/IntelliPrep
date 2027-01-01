import React, { useEffect, useRef } from 'react';
import { ArrowUp, Mic, X } from 'lucide-react';
import type { Nova } from '../../hooks/useNova';
import { cn } from '../UIComponents';

const ROUND = 'grid h-11 w-11 shrink-0 place-items-center rounded-full transition-[background-color,opacity] disabled:opacity-40';
const BOX = 'mx-4 mb-[calc(1rem+env(safe-area-inset-bottom))] flex items-end gap-1 rounded-[30px] bg-field p-2';
const BARS = [.45, .75, 1, .65, .9, .5, .8];

/** Takes the message box's place while the student talks. What they say is sent as a message. */
const Dictating: React.FC<{ nova: Nova }> = ({ nova: { dictation } }) => {
  const { state, level, finish, cancel } = dictation;
  const listening = state === 'listening';
  const sendButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (listening) sendButton.current?.focus({ preventScroll: true }); }, [listening]);
  return (
    <div role="group" aria-label="Speaking a message" className={cn(BOX, 'items-center shadow-[0_0_0_3px_rgb(var(--here))]')}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }}>
      <button type="button" onClick={cancel} aria-label="Cancel" title="Cancel" className={cn(ROUND, 'text-muted hover:bg-line hover:text-ink')}><X className="h-5 w-5" strokeWidth={1.75} /></button>
      <span className="flex h-8 shrink-0 items-center gap-1 px-1" aria-hidden="true">
        {BARS.map((bar, i) => <span key={i} className="w-1 rounded-full bg-here transition-[height] duration-100" style={{ height: 4 + (listening ? Math.min(1, level * 1.8) * bar * 28 : 0) }} />)}
      </span>
      <p className="min-w-0 flex-1 truncate pl-2" role="status">{listening ? 'Listening' : state === 'writing' ? 'Writing it out' : 'Starting the mic'}</p>
      <button ref={sendButton} type="button" onClick={finish} disabled={!listening} aria-label="Send what I said" title="Send" className={cn(ROUND, 'bg-btn text-btntext')}><ArrowUp className="h-5 w-5" /></button>
    </div>
  );
};

export const Composer: React.FC<{ nova: Nova; micInUse: boolean }> = ({ nova, micInUse }) => {
  const { typed, setTyped, name, dictation, thinking, isOpen } = nova;
  const box = useRef<HTMLTextAreaElement>(null);
  const dictating = dictation.state !== 'off';
  // A phone's keyboard would cover the panel the moment it opens.
  useEffect(() => { if (isOpen && !dictating && window.matchMedia('(pointer: fine)').matches) box.current?.focus({ preventScroll: true }); }, [isOpen, dictating]);
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = 'auto';
    box.current.style.height = `${Math.min(box.current.scrollHeight, 160)}px`;
  }, [typed, dictating]);
  if (dictating) return <Dictating nova={nova} />;
  return (
    <form onSubmit={e => { e.preventDefault(); nova.send(typed); }} className={cn(BOX, 'transition-shadow focus-within:shadow-[0_0_0_3px_rgb(var(--here))]')}>
      <textarea ref={box} rows={1} value={typed} onChange={e => setTyped(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); nova.send(typed); } }}
        placeholder={`Ask ${name}`} aria-label={`Message ${name}`}
        className="max-h-40 min-w-0 flex-1 resize-none bg-transparent py-2.5 pl-4 text-ink outline-none" />
      <button type="button" onClick={dictation.start} disabled={thinking || micInUse} aria-label="Speak your message" title="Speak" className={cn(ROUND, 'text-muted hover:bg-line hover:text-ink')}><Mic className="h-5 w-5" strokeWidth={1.75} /></button>
      <button type="submit" aria-label="Send" title="Send" disabled={thinking || !typed.trim()} className={cn(ROUND, 'bg-btn text-btntext')}><ArrowUp className="h-5 w-5" /></button>
    </form>
  );
};
