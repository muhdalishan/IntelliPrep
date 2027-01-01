import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../UIComponents';

export interface Step {
  /** done: answered or finished. now: the student is here. ahead: still to come. missed: got it wrong, look again. */
  state: 'done' | 'now' | 'ahead' | 'missed';
  /** What a screen reader says, for example "Question 3, answered". */
  label: string;
  /** An icon here takes the dot's place. Numbers aren't drawn: the label says them. */
  content?: React.ReactNode;
}

const DOT = {
  done: 'h-2.5 w-2.5 bg-ink',
  now: 'h-3 w-3 bg-here',
  ahead: 'h-2.5 w-2.5 shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]',
};

const Mark: React.FC<{ step: Step }> = ({ step: { state, content } }) => {
  if (state === 'missed') return <X aria-hidden="true" className="h-3.5 w-3.5 text-hereink" strokeWidth={2.5} />;
  if (state !== 'now' && React.isValidElement(content)) return <span aria-hidden="true" className="grid h-6 w-6 place-items-center">{content}</span>;
  return <span aria-hidden="true" className={cn('rounded-full', DOT[state])} />;
};

// The widest a step gets. Past that a short quiz would be a few dots lost on a long line.
const STEP_WIDTH = 48;
const SPOT = 'grid h-7 w-6 shrink-0 place-items-center rounded-item';

/** Equal steps as small dots on a thin line: quiz questions, cards due, papers read. Many steps wrap. */
export const StepTube: React.FC<{ steps: Step[]; label: string; onPick?: (index: number) => void; className?: string }> = ({ steps, label, onPick, className }) => (
  <ol aria-label={label} style={{ maxWidth: steps.length * STEP_WIDTH }} className={cn('-ml-[7px] grid w-full grid-cols-[repeat(auto-fit,minmax(28px,1fr))]', className)}>
    {steps.map((step, i) => (
      <li key={i} className="flex min-w-0 items-center" aria-current={step.state === 'now' ? 'step' : undefined}>
        {onPick
          ? <button type="button" aria-label={step.label} title={step.label} onClick={() => onPick(i)} className={cn(SPOT, 'transition-colors duration-150 hover:bg-wash')}><Mark step={step} /></button>
          : <span className={SPOT} title={step.label}><span className="sr-only">{step.label}</span><Mark step={step} /></span>}
        {i < steps.length - 1 && <span aria-hidden="true" className="-mx-1 h-0.5 flex-1 bg-hollow/40" />}
      </li>
    ))}
  </ol>
);
