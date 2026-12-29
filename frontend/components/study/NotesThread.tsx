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

const Source: React.FC<{ citation: Citation; showSubject: boolean }> = ({ citation: c, showSubject }) => (
  <li className="flex gap-3.5">
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-field text-[16px] font-medium tabular-nums">{c.number}</span>
    <div className="min-w-0 pt-0.5 [overflow-wrap:anywhere]">
      <p className="font-medium">{showSubject && c.subject_name ? `${c.subject_name}, ` : ''}{c.filename}, {pages(c.page_start, c.page_end)}</p>
      <p className="mt-0.5 text-[16px] text-muted">“{c.excerpt}”</p>
    </div>
  </li>
);

/** The conversation so far: each question, its answer, and the pages the answer came from. */
export const NotesThread: React.FC<{ thread: Exchange[]; asking: string | null; showSubject: boolean }> = ({ thread, asking, showSubject }) => (
  <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
    {thread.map(({ question, answer }, index) => (
      <div key={index} className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Asked>{question}</Asked>
        <p className={cn('max-w-[42em] whitespace-pre-wrap [overflow-wrap:anywhere]', !answer.in_notes && 'text-muted')}>{answer.answer}</p>
        {answer.citations.length > 0 && (
          <ol className="grid max-w-[42em] gap-4" aria-label="Where this came from">
            {answer.citations.map(c => <Source key={c.number} citation={c} showSubject={showSubject} />)}
          </ol>
        )}
      </div>
    ))}
    {asking && (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Asked>{asking}</Asked>
        <p className="flex items-center gap-2.5 text-muted"><Spinner />Reading your notes</p>
      </div>
    )}
  </div>
);
