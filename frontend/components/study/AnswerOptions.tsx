import React from 'react';
import { Check, X } from 'lucide-react';
import { cn, Spinner } from '../UIComponents';

interface AnswerOptionsProps {
  options: string[];
  chosen: number | null;
  onChoose: (index: number) => void;
  /** Once answered: which one was right. The options then lock. */
  correct?: number;
  /** The chosen answer is being checked. */
  checking?: boolean;
  /** Choosing only selects (a radio group) instead of answering straight away. */
  select?: boolean;
}

/** The answers to one question, one to a line. */
export const AnswerOptions: React.FC<AnswerOptionsProps> = ({ options, chosen, onChoose, correct, checking, select }) => {
  const answered = correct !== undefined;

  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
    const next = (all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length;
    all[next].focus();
    if (select) onChoose(next);
  };

  return (
    <div role={select ? 'radiogroup' : 'group'} aria-label={select ? 'Options' : 'Answers'} onKeyDown={move} className="grid max-w-[46em] gap-2">
      {options.map((option, i) => {
        const right = correct === i, wrong = answered && chosen === i && !right;
        const lit = right || (!answered && chosen === i);
        return (
          <button
            key={i}
            type="button"
            {...(select ? { role: 'radio', 'aria-checked': chosen === i, tabIndex: chosen === i || (chosen === null && i === 0) ? 0 : -1 } : {})}
            disabled={answered || checking}
            onClick={() => onChoose(i)}
            className={cn(
              'flex min-h-[52px] w-full items-center gap-3 rounded-card px-4 py-3 text-left leading-snug transition-[background-color,box-shadow] duration-150',
              lit ? 'bg-wash font-medium shadow-[inset_0_0_0_1.5px_rgb(var(--ink))]' : 'shadow-[inset_0_0_0_1px_rgb(var(--hollow)/.45)]',
              !lit && (answered ? 'text-muted' : 'hover:bg-wash'),
            )}
          >
            <span aria-hidden="true" className={cn('w-5 shrink-0', !lit && 'text-muted')}>{String.fromCharCode(65 + i)}</span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option}</span>
            {wrong && <span className="shrink-0 text-[15px]">Your answer</span>}
            {right && <span className="sr-only">Right answer</span>}
            {checking && chosen === i ? <Spinner /> : right ? <Check className="h-5 w-5 shrink-0" aria-hidden="true" /> : wrong && <X className="h-5 w-5 shrink-0 text-hereink" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
};
