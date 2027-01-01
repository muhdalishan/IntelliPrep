import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RotateCcw, Sparkles } from 'lucide-react';
import { Button, Card, cn, IconButton, Input, SectionHead } from './UIComponents';
import { notify } from './Feedback';
import { Exchange, NotesThread } from './study/NotesThread';
import { ScopeTube } from './study/ScopeTube';
import { askNotes, Citation } from '../services/documentService';

export type AskScope = 'subject' | 'all';

const SCOPES: { id: AskScope; label: string }[] = [
  { id: 'subject', label: 'This subject' },
  { id: 'all', label: 'All subjects' },
];

const STARTER_PROMPTS = [
  'Summarize the main concepts',
  'Key definitions & formulas',
  '3 likely short-answer questions',
];

export interface AskNotesProps {
  subjectId: string;
  enabled: boolean;
  searchable: boolean;
  selectedDocumentIds?: string[];
  selectedCount?: number;
  totalSources?: number;
  onScopeChange?: (scope: AskScope) => void;
  onOpenSources?: () => void;
  onCitationClick?: (citation: Citation) => void;
  bare?: boolean;
  className?: string;
}

/**
 * Conversation grounded in checked notes (or all subjects), answered with inline page citations.
 */
export const AskNotes: React.FC<AskNotesProps> = ({
  subjectId,
  enabled,
  searchable,
  selectedDocumentIds,
  selectedCount,
  totalSources,
  onScopeChange,
  onOpenSources,
  onCitationClick,
  bare = false,
  className,
}) => {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [scope, setScope] = useState<AskScope>('subject');
  const [thread, setThread] = useState<Exchange[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (thread.length || asking) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [thread.length, asking]);

  const Wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) =>
    bare ? (
      <div className={cn('flex h-full min-h-0 min-w-0 flex-col', className)}>{children}</div>
    ) : (
      <Card className={cn('min-w-0', className)}>{children}</Card>
    );

  if (!enabled) {
    return (
      <Wrapper>
        <div className={cn('flex flex-1 flex-col justify-center', bare && 'items-center px-6 py-10 text-center')}>
          <h2 className={bare ? 'text-[20px]' : undefined}>Ask your notes</h2>
          <p className="mt-2 max-w-[34em] text-[14px] text-muted">
            Sign in and save this subject to your account to chat with your sources and get inline page citations.
          </p>
        </div>
      </Wrapper>
    );
  }

  const filtering = scope === 'subject' && selectedDocumentIds !== undefined;
  const noSelection = filtering && selectedDocumentIds.length === 0 && (totalSources ?? 0) > 0;
  const canAsk = scope === 'all' || (searchable && !noSelection);

  const send = async (text: string) => {
    const q = text.trim();
    if (q.length < 3 || asking || !canAsk) return;
    setAsking(q);
    setQuestion('');
    try {
      const history = thread.filter(e => e.answer.in_notes).map(e => ({ question: e.question, answer: e.answer.answer }));
      const docIds = scope === 'subject' && selectedDocumentIds !== undefined ? selectedDocumentIds : undefined;
      const answer = await askNotes(scope === 'all' ? null : subjectId, q, history, docIds);
      setThread(current => [...current, { question: q, answer }]);
    } catch (error) {
      setQuestion(q);
      notify(error instanceof Error ? error.message : "Couldn't search your notes.", 'error');
    } finally {
      setAsking(null);
      input.current?.focus();
    }
  };

  const changeScope = (next: AskScope) => {
    if (next === scope) return;
    setScope(next);
    setThread([]);
    onScopeChange?.(next);
  };

  const latest = thread[thread.length - 1];

  const scopeLabel = (() => {
    if (scope === 'all') return 'All subjects';
    if (!searchable) return 'Add a source first';
    if (noSelection) return 'No sources selected';
    if (selectedCount !== undefined && totalSources !== undefined && totalSources > 0) {
      return selectedCount === totalSources
        ? `Cite pages · ${totalSources} source${totalSources === 1 ? '' : 's'}`
        : `Cite pages · ${selectedCount}/${totalSources} sources`;
    }
    return 'Cites exact pages';
  })();

  const header = bare ? (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="shrink-0 text-[17px] leading-tight">Ask</h2>
        <span className={cn('truncate text-[13px]', noSelection ? 'text-danger' : 'text-muted')}>
          {scopeLabel}
        </span>
        {onOpenSources && scope === 'subject' && (
          <button
            type="button"
            onClick={onOpenSources}
            className="shrink-0 rounded-full bg-field px-2 py-0.5 text-[12px] font-medium text-ink hover:bg-line lg:hidden"
          >
            Sources
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <ScopeTube label="Where to search" options={SCOPES} value={scope} onChange={changeScope} />
        {thread.length > 0 && (
          <IconButton size="sm" label="Start a new conversation" icon={RotateCcw} onClick={() => setThread([])} className="h-8 w-8" />
        )}
      </div>
    </div>
  ) : (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <SectionHead title="Ask your notes" note={scopeLabel} className="mb-0" />
      <div className="flex items-center gap-1">
        <ScopeTube label="Where to search" options={SCOPES} value={scope} onChange={changeScope} />
        {thread.length > 0 && <IconButton size="sm" label="Start a new conversation" icon={RotateCcw} onClick={() => setThread([])} />}
      </div>
    </div>
  );

  return (
    <Wrapper>
      {header}

      <div className={cn('min-h-0 flex-1 overflow-y-auto', bare ? 'px-5 pb-20 pt-5' : thread.length > 0 || asking ? 'my-5 max-h-[60vh]' : 'hidden')}>
        {thread.length > 0 || asking ? (
          <div aria-live="polite">
            <NotesThread thread={thread} asking={asking} showSubject={scope === 'all'} onCitationClick={onCitationClick} />
            <div ref={end} />
          </div>
        ) : bare ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center">
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-field text-muted">
              <Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h3 className="text-[19px]">
              {!searchable && scope === 'subject'
                ? 'Add notes to start chatting'
                : noSelection
                  ? 'Select at least one source'
                  : 'Ask anything from your sources'}
            </h3>
            <p className="mt-1 max-w-[30em] text-[14px] text-muted">
              {!searchable && scope === 'subject'
                ? 'Upload PDFs, slides, recordings, or paste text in Sources. Answers cite the exact page.'
                : noSelection
                  ? 'Check sources on the left (or switch to All subjects above) to ground your answers.'
                  : 'Answers stay strictly grounded in your checked notes with page references.'}
            </p>
            {canAsk && (
              <div className="mt-4 flex max-w-[34em] flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map(prompt => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => send(prompt)}
                    className="rounded-full bg-field px-3.5 py-1.5 text-[13px] text-ink transition-colors hover:bg-line"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className={cn(bare && 'shrink-0 border-t border-line px-4 py-3')}>
        {!asking && latest?.answer.follow_ups?.length ? (
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {latest.answer.follow_ups.map(followUp => (
              <Button
                key={followUp}
                variant="secondary"
                size="sm"
                className="h-auto min-h-8 shrink whitespace-normal px-3 py-1 text-left text-[13px] font-normal"
                onClick={() => send(followUp)}
              >
                {followUp}
              </Button>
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
            className="h-11 text-[15px]"
            placeholder={
              !searchable && scope === 'subject'
                ? 'Add a source first'
                : noSelection
                  ? 'Select a source first'
                  : thread.length
                    ? 'Ask a follow-up…'
                    : 'Ask your sources…'
            }
            disabled={!canAsk}
          />
          <Button type="submit" icon={ArrowUp} isLoading={Boolean(asking)} disabled={!canAsk || question.trim().length < 3} className="h-11 px-4">
            Ask
          </Button>
        </form>
      </div>
    </Wrapper>
  );
};
