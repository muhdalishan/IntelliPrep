import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RotateCcw } from 'lucide-react';
import { Button, Card, IconButton, Input, SectionHead } from './UIComponents';
import { notify } from './Feedback';
import { Exchange, NotesThread } from './study/NotesThread';
import { ScopeTube } from './study/ScopeTube';
import { askNotes } from '../services/documentService';

type Scope = 'subject' | 'all';

const SCOPES: { id: Scope; label: string }[] = [{ id: 'subject', label: 'This subject' }, { id: 'all', label: 'All subjects' }];

/**
 * A conversation with a subject's own notes (or all subjects' notes), answered with page citations.
 * Follow-up questions are understood in context, and each answer suggests what to ask next.
 * Works for subjects saved to the account, where documents are stored and indexed.
 */
export const AskNotes: React.FC<{ subjectId: string; enabled: boolean; searchable: boolean }> = ({ subjectId, enabled, searchable }) => {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>('subject');
  const [thread, setThread] = useState<Exchange[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (thread.length || asking) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [thread.length, asking]);

  if (!enabled) {
    return (
      <Card>
        <h2>Ask your notes</h2>
        <p className="mt-2 max-w-[38em] text-muted">This works for subjects saved to your account. Share this subject with a study group to save it, then upload your notes again</p>
      </Card>
    );
  }

  const canAsk = scope === 'all' || searchable;

  const send = async (text: string) => {
    const q = text.trim();
    if (q.length < 3 || asking) return;
    setAsking(q);
    setQuestion('');
    try {
      // Only answers that came from the notes are worth carrying into the next question.
      const history = thread.filter(e => e.answer.in_notes).map(e => ({ question: e.question, answer: e.answer.answer }));
      const answer = await askNotes(scope === 'all' ? null : subjectId, q, history);
      setThread(current => [...current, { question: q, answer }]);
    } catch (error) {
      setQuestion(q);
      notify(error instanceof Error ? error.message : "Couldn't search your notes.", 'error');
    } finally {
      setAsking(null);
      input.current?.focus();
    }
  };

  const changeScope = (next: Scope) => {
    if (next === scope) return;
    setScope(next);
    setThread([]); // a new scope is a new conversation
  };

  const latest = thread[thread.length - 1];

  return (
    <Card className="min-w-0">
      <SectionHead
        title="Ask your notes"
        note={scope === 'subject' ? 'Answers come only from your notes, with the page' : 'Searches every subject, and those your groups share with you'}
        action={(
          <div className="flex items-center gap-1">
            <ScopeTube label="Where to search" options={SCOPES} value={scope} onChange={changeScope} />
            {thread.length > 0 && <IconButton label="Start a new conversation" icon={RotateCcw} onClick={() => setThread([])} />}
          </div>
        )}
      />

      {(thread.length > 0 || asking) && (
        <div className="my-6 max-h-[60vh] overflow-y-auto" aria-live="polite">
          <NotesThread thread={thread} asking={asking} showSubject={scope === 'all'} />
          <div ref={end} />
        </div>
      )}

      {!asking && latest?.answer.follow_ups?.length ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {latest.answer.follow_ups.map(followUp => (
            <Button key={followUp} variant="secondary" size="sm" className="h-auto min-h-10 shrink whitespace-normal py-2 text-left font-normal" onClick={() => send(followUp)}>{followUp}</Button>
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
          placeholder={!canAsk ? 'Upload notes first' : thread.length ? 'Ask a follow-up' : 'Ask anything from your notes'}
          disabled={!canAsk}
        />
        <Button type="submit" icon={ArrowUp} isLoading={Boolean(asking)} disabled={!canAsk || question.trim().length < 3}>Ask</Button>
      </form>
    </Card>
  );
};
