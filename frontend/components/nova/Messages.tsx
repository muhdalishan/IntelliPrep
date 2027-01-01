import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { AlertTriangle, ArrowUpRight, Bell, CalendarDays, Check, Copy, FileText, ListTodo, StickyNote, X } from 'lucide-react';
import type { Nova } from '../../hooks/useNova';
import { Owl } from '../Owl';
import { Button, cn, IconButton } from '../UIComponents';
import { Message, Offer, offerLabel, ReceiptKind } from './model';

const NovaMarkdown = lazy(() => import('../NovaMarkdown'));

const RECEIPT_ICON: Record<ReceiptKind, React.ElementType> = {
  note: StickyNote, reminder: Bell, task: ListTodo, open: ArrowUpRight, exam: CalendarDays, warning: AlertTriangle, source: FileText,
};

const STARTERS = [
  'Explain a hard topic with an example',
  'Quiz me with 3 quick questions',
  'Help me plan revision for my exam',
  'Remind me to revise tomorrow at 9',
];

const Start: React.FC<{ nova: Nova }> = ({ nova }) => (
  <div className="flex min-h-full flex-col justify-end pb-2">
    <Owl pose="hello" className="-ml-3 mb-5 h-32" />
    <h2>What are you stuck on?</h2>
    <p className="mt-1 text-muted">Type a question, or tap the mic and say it</p>
    <div className="mt-5 grid gap-2">
      {STARTERS.map(text => (
        <button key={text} type="button" onClick={() => nova.send(text)} className="min-h-12 rounded-[24px] bg-field px-5 py-3 text-left transition-colors hover:bg-line">{text}</button>
      ))}
    </div>
  </div>
);

/** What Ollie did, and where its answer came from. */
const Receipts: React.FC<{ message: Message }> = ({ message }) => {
  const done = message.receipts?.filter(r => r.kind !== 'source') ?? [];
  const sources = message.receipts?.filter(r => r.kind === 'source') ?? [];
  return (
    <>
      {done.length > 0 && (
        <ul className="rounded-[20px] bg-field px-4">
          {done.map((receipt, i) => {
            const Icon = RECEIPT_ICON[receipt.kind];
            return (
              <li key={i} className={cn('flex items-start gap-3 border-t border-line py-3 text-[16px] first:border-0', receipt.kind === 'warning' && 'text-danger')}>
                <Icon className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{receipt.text}</span>
                {receipt.kind !== 'warning' && <Check className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-label="Done" />}
              </li>
            );
          })}
        </ul>
      )}
      {sources.length > 0 && (
        <div className="grid gap-2 text-[15px] text-muted">
          {sources.map((source, i) => (
            <figure key={i} className="border-l-[3px] border-line pl-3">
              {source.quote && i < 2 && <blockquote className="text-ink">“{source.quote}”</blockquote>}
              <figcaption className="[overflow-wrap:anywhere]">{source.text}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </>
  );
};

/** Something Ollie noticed that may be worth keeping. */
const OfferCard: React.FC<{ nova: Nova; message: Message; offer: Offer }> = ({ nova, message, offer }) => (
  <div className="rounded-[20px] bg-field p-4 pl-5">
    <p className="text-[15px] text-muted">{offer.reason || 'Worth keeping?'}</p>
    <p className="mt-0.5">{offerLabel(offer.action, nova.currentSubjectId, nova.accountNames)}</p>
    <div className="mt-3 flex gap-1" aria-live="polite">
      {offer.status === 'added' ? <span className="flex items-center gap-2"><Check className="h-5 w-5" strokeWidth={1.75} />Added</span>
        : offer.status === 'failed' ? <span className="text-danger">Couldn’t add that. Try asking {nova.name} directly</span>
          : <><Button size="sm" onClick={() => nova.acceptOffer(message.id, offer)}>Add</Button><Button size="sm" variant="ghost" className="hover:bg-line" onClick={() => nova.dismissOffer(message.id, offer.id)}>No thanks</Button></>}
    </div>
  </div>
);

const Answer: React.FC<{ nova: Nova; message: Message; last: boolean }> = ({ nova, message, last }) => (
  <div className="group grid gap-3">
    <Suspense fallback={<p className="whitespace-pre-wrap">{message.text}</p>}><NovaMarkdown text={message.text} /></Suspense>
    <Receipts message={message} />
    {message.offers?.filter(o => o.status !== 'dismissed').map(offer => <OfferCard key={offer.id} nova={nova} message={message} offer={offer} />)}
    <div className={cn('-ml-2.5 flex transition-opacity focus-within:opacity-100 group-hover:opacity-100', !last && 'lg:opacity-0')}>
      <IconButton size="sm" label={nova.copied === message.id ? 'Copied' : 'Copy'} icon={nova.copied === message.id ? Check : Copy} onClick={() => nova.copyMessage(message)} />
    </div>
    {last && !nova.thinking && !!message.followUps?.length && (
      <div className="grid justify-items-start gap-2">
        {message.followUps.map(text => <button key={text} type="button" onClick={() => nova.send(text)} className="min-h-10 rounded-[20px] bg-field px-4 py-2 text-left text-[16px] transition-colors hover:bg-line">{text}</button>)}
      </div>
    )}
  </div>
);

export const Messages: React.FC<{ nova: Nova }> = ({ nova }) => {
  const { messages, thinking, notice } = nova;
  const box = useRef<HTMLDivElement>(null);
  // A new question goes to the top, so its answer is read from the start and not from the end.
  const asked = [...messages].reverse().find(m => m.role === 'user')?.id;
  useEffect(() => {
    const question = asked && box.current?.querySelector<HTMLElement>(`[data-id="${asked}"]`);
    if (question && box.current) box.current.scrollTo({ top: question.offsetTop - box.current.offsetTop - 16, behavior: 'smooth' });
  }, [asked]);
  useEffect(() => { if (notice) box.current?.scrollTo({ top: 0, behavior: 'smooth' }); }, [notice]);
  const lastAnswer = [...messages].reverse().find(m => m.role === 'assistant')?.id;
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
      {notice && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-[20px] bg-here py-2 pl-5 pr-2 text-on">
          <span className="flex-1 py-1.5">{notice}</span>
          <button type="button" onClick={() => nova.setNotice(null)} aria-label="Dismiss" className="grid h-10 w-10 shrink-0 place-items-center rounded-full"><X className="h-5 w-5" /></button>
        </div>
      )}
      {!messages.length && !thinking ? <Start nova={nova} /> : (
        <div className="grid min-h-full content-start gap-6 pb-[45dvh]">
          {messages.map(message => message.role === 'user'
            ? <p key={message.id} data-id={message.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-[24px] bg-tube px-5 py-3 text-white [overflow-wrap:anywhere]">{message.text}</p>
            : <Answer key={message.id} nova={nova} message={message} last={message.id === lastAnswer} />)}
          {thinking && <p role="status" className="text-muted">Thinking</p>}
        </div>
      )}
    </div>
  );
};
