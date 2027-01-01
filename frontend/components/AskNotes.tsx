import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RotateCcw } from 'lucide-react';
import { Button, Card, cn, IconButton, Input } from './UIComponents';
import { notify } from './Feedback';
import { Exchange, NotesThread } from './study/NotesThread';
import { RowMenu } from './RowMenu';
import { askNotes, Citation } from '../services/documentService';

export type AskScope = 'subject' | 'all';

const STARTERS = ['Summarise the main ideas', 'List the key definitions and formulas', 'Ask me three likely exam questions'];

/** A conversation with the ticked notes (or every subject's), answered with the page it came from. */
export const AskNotes: React.FC<{
  subjectId: string;
  enabled: boolean;
  searchable: boolean;
  /** The ticked notes. With none ticked, the whole subject is searched. */
  selectedDocumentIds?: string[];
  totalSources?: number;
  onScopeChange?: (scope: AskScope) => void;
  /** Goes back to searching every note here. */
  onAllNotes?: () => void;
  /** Lets the student tick which notes to search. Left out, that choice isn't offered. */
  onChooseNotes?: () => void;
  onCitationClick?: (citation: Citation) => void;
  className?: string;
}> = ({ subjectId, enabled, searchable, selectedDocumentIds, totalSources = 0, onScopeChange, onAllNotes, onChooseNotes, onCitationClick, className }) => {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [scope, setScope] = useState<AskScope>('subject');
  const [thread, setThread] = useState<Exchange[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  // An answer that arrives after the conversation was cleared doesn't belong to the new one.
  const conversation = useRef(0);

  useEffect(() => {
    if (thread.length || asking) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [thread.length, asking]);

  if (!enabled) {
    return (
      <Card className={cn('min-w-0', className)}>
        <h2>Ask your notes</h2>
        <p className="mt-2 max-w-[34em] text-muted">Sign in and save this subject to your account to ask questions and see the page each answer came from</p>
      </Card>
    );
  }

  const canAsk = scope === 'all' || searchable;
  const ticked = selectedDocumentIds?.length ?? 0;

  const send = async (text: string) => {
    const q = text.trim();
    if (q.length < 3 || asking || !canAsk) return;
    const started = conversation.current;
    setAsking(q);
    setQuestion('');
    try {
      // Only answers that came from the notes are worth carrying into the next question.
      const history = thread.filter(e => e.answer.in_notes).map(e => ({ question: e.question, answer: e.answer.answer }));
      const answer = await askNotes(scope === 'all' ? null : subjectId, q, history, ticked ? selectedDocumentIds : undefined);
      if (started === conversation.current) setThread(current => [...current, { question: q, answer }]);
    } catch (error) {
      if (started !== conversation.current) return;
      setQuestion(q);
      notify(error instanceof Error ? error.message : "Couldn't search your notes.", 'error');
    } finally {
      if (started === conversation.current) {
        setAsking(null);
        input.current?.focus({ preventScroll: true });
      }
    }
  };

  const clear = () => { conversation.current += 1; setThread([]); setAsking(null); };
  const changeScope = (next: AskScope) => {
    if (next === scope) return;
    setScope(next);
    clear(); // a new scope is a new conversation
    onScopeChange?.(next);
  };

  const latest = thread[thread.length - 1];
  const some = ticked > 0 && ticked < totalSources;
  const searching = scope === 'all' ? 'All subjects' : some ? `${ticked} note${ticked === 1 ? '' : 's'}` : 'All notes here';
  const scopes = [
    { label: 'All notes here', checked: scope === 'subject' && !some, onSelect: () => { changeScope('subject'); onAllNotes?.(); } },
    ...(onChooseNotes && searchable ? [{ label: 'Choose notes', checked: scope === 'subject' && some, onSelect: () => { changeScope('subject'); onChooseNotes(); } }] : []),
    { label: 'All subjects', checked: scope === 'all', onSelect: () => changeScope('all') },
  ];

  return (
    <Card className={cn('min-w-0', className)}>
      <div className="flex flex-wrap items-center gap-x-2">
        <h2 className="mr-auto">Ask your notes</h2>
        {(thread.length > 0 || asking) && <IconButton size="sm" label="Start a new conversation" icon={RotateCcw} onClick={clear} />}
        <RowMenu label={`${searching}, where to search`} text={searching} items={scopes} className="-mr-3" />
      </div>

      {thread.length > 0 || asking ? (
        <div className="my-5 max-h-[55vh] overflow-y-auto" aria-live="polite">
          <NotesThread thread={thread} asking={asking} showSubject={scope === 'all'} onCitationClick={onCitationClick} />
          <div ref={end} />
        </div>
      ) : canAsk && (
        <ul className="mb-4 mt-2" aria-label="Questions to start with">
          {STARTERS.map(starter => (
            <li key={starter}>
              <button type="button" onClick={() => send(starter)} className="min-h-11 w-full rounded-item py-2 text-left text-muted transition-colors hover:text-ink">{starter}</button>
            </li>
          ))}
        </ul>
      )}

      {!asking && latest?.answer.follow_ups?.length ? (
        <div className="-mx-3.5 mb-3 grid justify-items-start">
          {latest.answer.follow_ups.map(followUp => (
            <Button key={followUp} variant="ghost" size="sm" className="h-auto min-h-[var(--control-sm)] shrink justify-start whitespace-normal py-1.5 text-left font-normal" onClick={() => send(followUp)}>{followUp}</Button>
          ))}
        </div>
      ) : null}

      <form onSubmit={e => { e.preventDefault(); send(question); }} className="flex gap-2">
        <label className="sr-only" htmlFor="ask-notes">Your question</label>
        <Input
          ref={input}
          id="ask-notes"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          maxLength={1000}
          placeholder={!canAsk ? 'Add a note first' : thread.length ? 'Ask a follow-up' : 'Ask a question'}
          disabled={!canAsk}
        />
        <Button type="submit" icon={ArrowUp} isLoading={Boolean(asking)} disabled={!canAsk || question.trim().length < 3}>Ask</Button>
      </form>
    </Card>
  );
};
