import React from 'react';
import { Button, Card, cn } from '../../components/UIComponents';

export interface StartStep { title: string; note: string; action: string; done: boolean; onGo: () => void }

/** A new subject: what to do first, second and third. */
export const StartHere: React.FC<{ steps: StartStep[] }> = ({ steps }) => {
  const now = steps.findIndex(s => !s.done);
  return (
    <Card>
      <h2>{now > 0 ? 'Keep going' : 'Start here'}</h2>
      <ol className="mt-3">
        {steps.map((step, i) => (
          <li key={step.title} aria-current={i === now ? 'step' : undefined} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
            <span className="grid w-3 shrink-0 place-items-center self-start pt-[7px]" aria-hidden="true">
              <span className={cn('rounded-full', step.done ? 'h-2.5 w-2.5 bg-ink' : i === now ? 'h-3 w-3 bg-here' : 'h-2.5 w-2.5 shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]')} />
            </span>
            <span className="min-w-0 flex-1 basis-44">
              <span className={cn('block', i === now ? 'font-medium' : 'text-muted')}>{step.title}{step.done && <span className="sr-only">, done</span>}</span>
              {i === now && <span className="block text-[15px] text-muted">{step.note}</span>}
            </span>
            {i === now && <Button className="max-sm:w-full" onClick={step.onGo}>{step.action}</Button>}
          </li>
        ))}
      </ol>
    </Card>
  );
};
