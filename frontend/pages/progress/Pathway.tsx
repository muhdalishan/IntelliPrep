import React from 'react';
import { Button, cn } from '../../components/UIComponents';
import { PathStep } from '../../services/masteryService';
import { askNova } from './actions';

const questionFor = (step: PathStep) => step.kind === 'try'
  ? `Give me a quick overview of "${step.chapter}", then quiz me on it.`
  : `I'm weak at "${step.topic || step.chapter}". Explain it step by step, then test me.`;

/** What to do next, in order, down one tube. The first step is the one to do now. */
export const Pathway: React.FC<{ steps: PathStep[]; answered: number; onPractise: (topic: string) => void }> = ({ steps, answered, onPractise }) => (
  <section aria-labelledby="path-title">
    <h2 id="path-title" className="mb-5">What to do next</h2>
    {steps.length ? (
      <ol className="relative">
        <li aria-hidden="true" className="absolute inset-y-0 left-0 w-[60px] rounded-full bg-tube" />
        {steps.map((step, i) => (
          <li key={`${step.kind}-${step.topic || step.chapter}`} className="relative min-h-[60px] pb-9 pl-[80px] pt-1.5 last:pb-3">
            <span aria-hidden="true" className={cn('absolute rounded-full', i === 0 ? 'left-1.5 top-1.5 h-12 w-12 bg-here' : 'left-3 top-1.5 h-9 w-9 shadow-[inset_0_0_0_3px_rgb(var(--hollow))]')} />
            <h3 className="text-[20px] [overflow-wrap:anywhere]">{step.title}</h3>
            <p className="mt-0.5 text-[16px] text-muted [overflow-wrap:anywhere]">{step.reason}{step.topic && step.topic !== step.chapter && `, in ${step.chapter}`}</p>
            <div className="mt-3 flex flex-wrap gap-1">
              <Button size="sm" variant={i === 0 ? 'primary' : 'secondary'} className={cn(i > 0 && 'bg-panel')} onClick={() => onPractise(step.topic || step.chapter)}>{step.kind === 'try' ? 'Take a quiz' : 'Practise'}</Button>
              <Button size="sm" variant="ghost" onClick={() => askNova(questionFor(step))}>Ask Nova</Button>
            </div>
          </li>
        ))}
      </ol>
    ) : <p className="text-muted">{answered ? 'On top of everything tested so far. Take a quiz on something new to keep going' : 'Take a quiz and your next steps show up here'}</p>}
  </section>
);
