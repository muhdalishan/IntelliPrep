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

const FITS_CIRCLE = 12;

/** The answers to one question, in a dark tube: circles when they are all very short, long pills otherwise. */
export const AnswerOptions: React.FC<AnswerOptionsProps> = ({ options, chosen, onChoose, correct, checking, select }) => {
  const answered = correct !== undefined;
  const round = options.length === 4 && options.every(o => o.length <= FITS_CIRCLE && o.split(' ').every(word => word.length <= 9));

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
    <div
      role={select ? 'radiogroup' : 'group'}
      aria-label={select ? 'Options' : 'Answers'}
      onKeyDown={move}
      className={cn('grid bg-tube', round ? 'grid-cols-2 gap-y-4 rounded-[72px] p-4 [@container_(min-width:600px)]:grid-cols-4' : 'gap-1 rounded-[36px] p-2')}
    >
      {options.map((option, i) => {
        const right = correct === i, wrong = answered && chosen === i && !right;
        const lit = right || (!answered && chosen === i);
        const mark = checking && chosen === i ? <Spinner /> : right ? <Check className="h-5 w-5" /> : wrong ? <X className="h-5 w-5" /> : null;
        return (
          <button
            key={i}
            type="button"
            {...(select ? { role: 'radio', 'aria-checked': chosen === i, tabIndex: chosen === i || (chosen === null && i === 0) ? 0 : -1 } : {})}
            disabled={answered || checking}
            onClick={() => onChoose(i)}
            className={cn(
              'transition-[background-color,color,box-shadow] duration-200 focus-visible:outline-white',
              round ? 'mx-auto grid h-28 w-28 place-items-center rounded-full p-3 text-center text-[19px] leading-tight lg:h-32 lg:w-32 lg:text-[21px]' : 'flex min-h-[60px] w-full items-center gap-4 rounded-[28px] py-2 pl-2 pr-5 text-left text-[18px] leading-snug',
              lit ? 'bg-done font-medium text-on' : answered ? 'text-soft' : 'text-white hover:bg-white/10',
              round && !lit && (answered ? 'shadow-[inset_0_0_0_4px_rgb(var(--hollow))]' : 'shadow-[inset_0_0_0_4px_rgb(var(--done))]'),
            )}
          >
            {round ? <span className="grid justify-items-center gap-1">{option}{mark}</span> : (
              <>
                <span aria-hidden="true" className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full font-medium', lit ? 'bg-tube text-white' : 'shadow-[inset_0_0_0_3px_rgb(var(--hollow))]')}>
                  {mark ?? String.fromCharCode(65 + i)}
                </span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option}</span>
              </>
            )}
            {right && <span className="sr-only">Right answer</span>}
            {wrong && (round ? <span className="sr-only">Your answer</span> : <span className="shrink-0 text-[15px]">Your answer</span>)}
          </button>
        );
      })}
    </div>
  );
};
