import React from 'react';
import { cn } from '../UIComponents';

export interface Step {
  /** done: answered or finished. now: the student is here. ahead: still to come. missed: got it wrong, look again. */
  state: 'done' | 'now' | 'ahead' | 'missed';
  /** What a screen reader says, for example "Question 3, answered". */
  label: string;
  content?: React.ReactNode;
}

const LOOK = {
  done: 'bg-done text-on',
  now: 'scale-[1.18] bg-here font-medium text-on shadow-[0_0_0_6px_rgb(var(--tube))]',
  ahead: 'text-soft shadow-[inset_0_0_0_3px_rgb(var(--hollow))]',
  missed: 'bg-here text-on',
};
// With many steps on a phone the circles are small and close, so the current one can't grow over its neighbours.
const CROWD = 8;
const CROWDED = 'max-sm:text-[14px] max-sm:shadow-none max-sm:scale-110';
const CROWDED_RING = 'max-sm:text-[14px] max-sm:shadow-[inset_0_0_0_2px_rgb(var(--hollow))]';

const CIRCLE = 'grid aspect-square w-full place-items-center rounded-full text-[17px] tabular-nums transition-[background-color,color,transform] duration-200 ease-settle';

/** Equal steps as circles along one tube: quiz questions, cards due, papers read. */
export const StepTube: React.FC<{ steps: Step[]; label: string; onPick?: (index: number) => void; className?: string }> = ({ steps, label, onPick, className }) => {
  const look = (state: Step['state']) => cn(CIRCLE, LOOK[state], steps.length > CROWD && (state === 'now' ? CROWDED : state === 'ahead' ? CROWDED_RING : 'max-sm:text-[14px]'));
  return (
    <ol aria-label={label} className={cn('flex min-h-14 items-center justify-between gap-1 rounded-full bg-tube p-1.5', className)}>
      {steps.map(({ state, label: name, content }, i) => (
        <li key={i} className="w-11 min-w-0" aria-current={state === 'now' ? 'step' : undefined}>
          {onPick
            ? <button type="button" aria-label={name} onClick={() => onPick(i)} className={cn(look(state), 'focus-visible:outline-white', state === 'ahead' && 'hover:text-white')}>{content}</button>
            : <span className={look(state)}><span className="sr-only">{name}</span><span aria-hidden="true">{content}</span></span>}
        </li>
      ))}
    </ol>
  );
};
