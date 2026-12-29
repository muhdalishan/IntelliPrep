import React from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, cn, EmptyState } from '../../components/UIComponents';

const STEPS = ['Name your subject', 'Upload your notes', 'Practise what comes next'];

/** A student's first visit: what happens here, and the one thing to do. */
export const StartScreen: React.FC<{ name: string; onAdd: () => void; onSamples: () => void }> = ({ name, onAdd, onSamples }) => (
  <Card className="pb-8 lg:pb-14">
    <EmptyState pose="hello" className="pb-8" title={`Hello ${name}, which exam is first?`} note="Add the subject and its notes, and its topics line up here in the order to learn them"
      action={<>
        <Button size="lg" icon={Plus} onClick={onAdd}>Add your first subject</Button>
        <Button size="lg" variant="secondary" onClick={onSamples}>Try sample subjects</Button>
      </>} />
    <ol aria-label="How it works" className="mx-auto grid max-w-[980px] gap-2 rounded-[44px] bg-tube p-3 text-white md:flex md:justify-between md:rounded-full md:pr-8">
      {STEPS.map((step, i) => (
        <li key={step} className="flex items-center gap-3.5">
          <span className={cn('grid h-16 w-16 shrink-0 place-items-center rounded-full text-[25px] font-medium', i === 0 ? 'bg-here text-on' : 'border-[3px] border-hollow')}>{i + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  </Card>
);
