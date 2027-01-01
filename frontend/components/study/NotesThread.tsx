import React from 'react';
import { cn, Spinner } from '../UIComponents';
import type { Citation, NotesAnswer } from '../../services/documentService';

export interface Exchange {
  question: string;
  answer: NotesAnswer;
}

const pages = (start: number, end: number) => (start === end ? `p. ${start}` : `pp. ${start}–${end}`);

const Asked: React.FC<{ children: string }> = ({ children }) => (
  <p className="ml-auto w-fit max-w-[85%] rounded-card bg-wash px-4 py-2.5 [overflow-wrap:anywhere]">{children}</p>
);

const Source: React.FC<{ citation: Citation; showSubject: boolean; onClick?: (citation: Citation) => void }> = ({ citation: c, showSubject, onClick }) => {
  const body = (
    <>
      <span className="w-5 shrink-0 tabular-nums text-muted">{c.number}</span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="block">{showSubject && c.subject_name ? `${c.subject_name}, ` : ''}{c.filename}, {pages(c.page_start, c.page_end)}</span>
        <span className="line-clamp-2 text-muted">“{c.excerpt}”</span>
      </span>
    </>
  );
  const row = 'flex w-full px-2 py-1.5 text-left text-[15px]';
  return <li>{onClick ? <button type="button" onClick={() => onClick(c)} className={cn(row, 'rounded-item transition-colors hover:bg-wash')}>{body}</button> : <span className={row}>{body}</span>}</li>;
};

/** The conversation so far: each question, its answer, and the pages the answer came from. */
export const NotesThread: React.FC<{
  thread: Exchange[];
  asking: string | null;
  showSubject: boolean;
  onCitationClick?: (citation: Citation) => void;
}> = ({ thread, asking, showSubject, onCitationClick }) => (
  <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
    {thread.map(({ question, answer }, index) => (
      <div key={index} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Asked>{question}</Asked>
        <p className={cn('max-w-[44em] whitespace-pre-wrap leading-[1.6] [overflow-wrap:anywhere]', !answer.in_notes && 'text-muted')}>{answer.answer}</p>
        {answer.citations.length > 0 && (
          <ol className="-mx-2 max-w-[44em]" aria-label="Where this came from">
            {answer.citations.map(c => <Source key={c.number} citation={c} showSubject={showSubject} onClick={onCitationClick} />)}
          </ol>
        )}
      </div>
    ))}
    {asking && (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Asked>{asking}</Asked>
        <p className="flex items-center gap-2.5 text-[15px] text-muted"><Spinner />Reading your notes</p>
      </div>
    )}
  </div>
);
