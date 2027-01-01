import React, { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { RowMenu } from '../../components/RowMenu';
import { Button, Card, cn } from '../../components/UIComponents';
import { PathStep } from '../../services/masteryService';
import { askNova } from './actions';

const questionFor = (step: PathStep) => step.kind === 'try'
  ? `Give me a quick overview of "${step.chapter}", then quiz me on it.`
  : `I'm weak at "${step.topic || step.chapter}". Explain it step by step, then test me.`;

const MOST = 4;

/** What to do next, in order, down one thin line. The first step is the one to do now. */
export const Pathway: React.FC<{ steps: PathStep[]; answered: number; onPractise: (topic: string) => void }> = ({ steps, answered, onPractise }) => {
  const [all, setAll] = useState(false);
  return (
    <Card role="region" aria-labelledby="path-title">
      <h2 id="path-title" className="mb-2">What to do next</h2>
      {steps.length ? (
        <ol>
          {(all ? steps : steps.slice(0, MOST)).map((step, i) => (
            <li key={`${step.kind}-${step.topic || step.chapter}`} className="group relative flex items-center gap-2 py-2.5 pl-7">
              <span aria-hidden="true" className="absolute -bottom-3 left-[5px] top-8 w-0.5 bg-hollow/40 group-last:hidden" />
              <span aria-hidden="true" className={cn('absolute rounded-full', i === 0 ? 'left-0 top-[15px] h-3 w-3 bg-here' : 'left-px top-4 h-2.5 w-2.5 shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]')} />
              <div className="min-w-0 flex-1">
                <h3 className="[overflow-wrap:anywhere]">{step.title}</h3>
                <p className="text-[15px] text-muted [overflow-wrap:anywhere]">{step.reason}{step.topic && step.topic !== step.chapter && `, in ${step.chapter}`}</p>
              </div>
              <Button size="sm" variant={i === 0 ? 'primary' : 'ghost'} className={cn(i > 0 && 'text-ink')} onClick={() => onPractise(step.topic || step.chapter)}>{step.kind === 'try' ? 'Take a quiz' : 'Practise'}</Button>
              <RowMenu label={`More for ${step.title}`} className="-mr-2" items={[{ label: 'Ask Ollie', icon: MessageCircle, onSelect: () => askNova(questionFor(step)) }]} />
            </li>
          ))}
        </ol>
      ) : <p className="text-muted">{answered ? 'On top of everything tested so far. Take a quiz on something new to keep going' : 'Take a quiz and your next steps show up here'}</p>}
      {steps.length > MOST && (
        <Button variant="ghost" size="sm" className="-mb-2 ml-3.5 mt-1" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${steps.length}`}</Button>
      )}
    </Card>
  );
};
