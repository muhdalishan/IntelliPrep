import React from 'react';
import { cn, Spinner } from '../UIComponents';
import type { Citation, NotesAnswer } from '../../services/documentService';

export interface Exchange {
  question: string;
  answer: NotesAnswer;
}

const pages = (start: number, end: number) => (start === end ? `p. ${start}` : `pp. ${start}–${end}`);

const Asked: React.FC<{ children: string }> = ({ children }) => (
  <p className="ml-auto w-fit max-w-[85%] rounded-[24px] bg-tube px-5 py-3 text-white [overflow-wrap:anywhere]">{children}</p>
);

const Source: React.FC<{ citation: Citation; showSubject: boolean; onClick?: (citation: Citation) => void }> = ({ citation: c, showSubject, onClick }) => {
  const body = (
    <>
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-field text-[14px] font-medium tabular-nums text-ink">{c.number}</span>
      <div className="min-w-0 pt-0.5 [overflow-wrap:anywhere]">
        <p className="text-[15px] font-medium text-ink">{showSubject && c.subject_name ? `${c.subject_name}, ` : ''}{c.filename}, {pages(c.page_start, c.page_end)}</p>
        <p className="mt-0.5 text-[14px] text-muted">“{c.excerpt}”</p>
      </div>
    </>
  );
  if (onClick) {
    return (
      <li>
        <button
          type="button"
          onClick={() => onClick(c)}
          className="flex w-full gap-3 rounded-item p-1.5 text-left transition-colors hover:bg-field"
        >
          {body}
        </button>
      </li>
    );
  }
  return <li className="flex gap-3 p-1.5">{body}</li>;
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
        <p className={cn('max-w-[44em] whitespace-pre-wrap text-[16px] leading-[1.6] [overflow-wrap:anywhere]', !answer.in_notes && 'text-muted')}>{answer.answer}</p>
        {answer.citations.length > 0 && (
          <ol className="grid max-w-[44em] gap-2 border-t border-line pt-3" aria-label="Where this came from">
            {answer.citations.map(c => (
              <Source key={c.number} citation={c} showSubject={showSubject} onClick={onCitationClick} />
            ))}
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
