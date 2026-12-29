import React from 'react';
import { Check } from 'lucide-react';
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
          <li key={step.title} aria-current={i === now ? 'step' : undefined} className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line py-5 first:border-0">
            <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-full text-[20px] font-medium', step.done ? 'bg-done text-on' : i === now ? 'bg-here text-on' : 'bg-field text-muted')}>
              {step.done ? <Check className="h-6 w-6" aria-label="Done" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 basis-44">
              <span className={cn('block text-[20px] font-medium leading-[1.3]', !step.done && i > now && 'text-muted')}>{step.title}</span>
              <span className="block text-muted">{step.note}</span>
            </span>
            {i === now && <Button size="lg" className="max-sm:w-full" onClick={step.onGo}>{step.action}</Button>}
          </li>
        ))}
      </ol>
    </Card>
  );
};
