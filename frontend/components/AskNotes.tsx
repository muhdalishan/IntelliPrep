import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, BookOpenCheck, CheckCircle2, Loader2, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import { Button, Card, cn } from './UIComponents';
import { confirmAction, notify } from './Feedback';
import { askNotes, deleteDocument, listDocuments, NotesAnswer, StoredDocument } from '../services/documentService';

const POLL_MS = 3000;

const pages = (start: number, end: number) => (start === end ? `p. ${start}` : `pp. ${start}–${end}`);

type Scope = 'subject' | 'all';

interface Exchange {
  question: string;
  answer: NotesAnswer;
}

/**
 * A conversation with a subject's own notes (or all subjects' notes), answered with page citations.
 * Follow-up questions are understood in context, and each answer suggests what to ask next.
 * Works for subjects saved to the account, where documents are stored and indexed.
 */
export const AskNotes: React.FC<{ subjectId: string; enabled: boolean; refreshKey: number }> = ({ subjectId, enabled, refreshKey }) => {
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>('subject');
  const [thread, setThread] = useState<Exchange[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      setDocuments(await listDocuments(subjectId));
    } catch {
      // The library just stays as it was; uploads and questions show their own errors.
    }
  }, [enabled, subjectId]);

  useEffect(() => { refresh(); }, [refresh, refreshKey]);

  // Keep checking while a document is still being made searchable.
  const processing = documents.some(d => d.status === 'processing' || d.status === 'uploaded');
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(timer);
  }, [processing, refresh]);

  useEffect(() => {
    if (thread.length || asking) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [thread.length, asking]);

  if (!enabled) {
    return (
      <Card className="flex items-start gap-3 border border-gray-200 bg-white p-5 text-left dark:border-gray-700 dark:bg-gray-800">
        <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-500" />
        <div>
          <h4 className="text-sm font-bold text-gray-800 dark:text-white">Ask your notes, with page citations</h4>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Works for subjects saved to your account. Share this subject in the <strong>Group</strong> section to save it, then upload your notes again to make them searchable.
          </p>
        </div>
      </Card>
    );
  }

  const searchable = documents.filter(d => d.status === 'completed').length;
  const canAsk = scope === 'all' || searchable > 0;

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

  const remove = async (doc: StoredDocument) => {
    const ok = await confirmAction({
      title: `Delete ${doc.filename}?`,
      message: 'It will no longer be searched or cited, for you or your groups.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDocument(doc.id);
      setDocuments(current => current.filter(d => d.id !== doc.id));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't delete the document.", 'error');
    }
  };

  const latest = thread[thread.length - 1];

  return (
    <Card className="space-y-5 border border-gray-200 bg-white p-5 text-left dark:border-gray-700 dark:bg-gray-800 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-white">
            <BookOpenCheck className="h-4 w-4 text-primary-500" /> Ask your notes
          </h4>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {scope === 'subject'
              ? "Answers come only from this subject's documents, with the page each point came from."
              : 'Searches the notes in all your subjects, and the subjects your groups share with you.'}
            {' '}Ask follow-ups; it remembers the conversation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label="Where to search" className="flex rounded-lg border border-gray-200 p-0.5 text-xs dark:border-gray-700">
            {(['subject', 'all'] as Scope[]).map(option => (
              <button
                key={option}
                role="radio"
                aria-checked={scope === option}
                onClick={() => changeScope(option)}
                className={cn(
                  'rounded-md px-2.5 py-1 font-medium transition-colors',
                  scope === option ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200',
                )}
              >
                {option === 'subject' ? 'This subject' : 'All subjects'}
              </button>
            ))}
          </div>
          {thread.length > 0 && (
            <button
              onClick={() => setThread([])}
              title="Start a new conversation"
              aria-label="Start a new conversation"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-200"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {(thread.length > 0 || asking) && (
        <div className="max-h-[32rem] space-y-4 overflow-y-auto pr-1" aria-live="polite">
          {thread.map((exchange, index) => (
            <div key={index} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary-600 px-3.5 py-2 text-sm text-white">{exchange.question}</p>
              <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900/40">
                <p className={cn('whitespace-pre-wrap text-sm leading-relaxed', exchange.answer.in_notes ? 'text-gray-800 dark:text-gray-100' : 'text-gray-500')}>
                  {exchange.answer.answer}
                </p>
                {exchange.answer.citations.length > 0 && (
                  <ol className="mt-3 space-y-2 border-t border-gray-200 pt-3 dark:border-gray-700">
                    {exchange.answer.citations.map(c => (
                      <li key={c.number} className="text-xs text-gray-500 dark:text-gray-400">
                        <span className="font-bold text-primary-600 dark:text-primary-400">
                          [{c.number}] {scope === 'all' && c.subject_name ? `${c.subject_name} · ` : ''}{c.filename}, {pages(c.page_start, c.page_end)}
                        </span>
                        <span className="mt-0.5 block italic">“{c.excerpt}”</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ))}
          {asking && (
            <div className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary-600/80 px-3.5 py-2 text-sm text-white">{asking}</p>
              <p className="flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading your notes…</p>
            </div>
          )}
          <div ref={end} />
        </div>
      )}

      {!asking && latest?.answer.follow_ups?.length ? (
        <div className="flex flex-wrap gap-2">
          {latest.answer.follow_ups.map(followUp => (
            <button
              key={followUp}
              onClick={() => send(followUp)}
              className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-left text-xs text-gray-700 transition-colors hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-primary-700 dark:hover:bg-primary-950/30 dark:hover:text-primary-300"
            >
              {followUp}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={e => { e.preventDefault(); send(question); }} className="flex gap-2">
        <label className="sr-only" htmlFor="ask-notes">Your question</label>
        <input
          ref={input}
          id="ask-notes"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          maxLength={1000}
          placeholder={!canAsk ? 'Upload notes first to ask about them' : thread.length ? 'Ask a follow-up…' : 'e.g. Explain AVL rotations with an example'}
          disabled={!canAsk}
          className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900"
        />
        <Button type="submit" size="sm" disabled={!canAsk || Boolean(asking) || question.trim().length < 3} className="gap-2 rounded-xl px-4" aria-label="Ask">
          {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />} Ask
        </Button>
      </form>

      <div>
        <p className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400">Searchable documents in this subject ({documents.length})</p>
        {documents.length === 0 ? (
          <p className="text-xs text-gray-500">Upload a PDF or text file above; it's saved to this subject and made searchable.</p>
        ) : (
          <ul className="space-y-2">
            {documents.map(doc => (
              <li key={doc.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2 dark:border-gray-700 dark:bg-gray-900/30">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-gray-700 dark:text-gray-200">{doc.filename}</p>
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    {doc.status === 'completed' && <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-3 w-3" /> Searchable · {doc.chunk_count} passages{doc.page_count ? ` · ${doc.page_count} pages` : ''}</span>}
                    {(doc.status === 'processing' || doc.status === 'uploaded') && <span className="inline-flex items-center gap-1 text-primary-600"><Loader2 className="h-3 w-3 animate-spin" /> Making searchable…</span>}
                    {doc.status === 'failed' && <span className="inline-flex items-center gap-1 text-red-600"><TriangleAlert className="h-3 w-3" /> {doc.failure_reason || 'Processing failed'}</span>}
                    {!doc.owned && <span className="ml-1">· shared with you</span>}
                  </p>
                </div>
                {doc.owned && (
                  <button onClick={() => remove(doc)} aria-label={`Delete ${doc.filename}`} className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/30">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
};
