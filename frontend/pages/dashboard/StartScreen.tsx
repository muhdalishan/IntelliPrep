import React from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, cn, EmptyState } from '../../components/UIComponents';

const STEPS = ['Name your subject', 'Upload your notes', 'Practise what comes next'];

/** A student's first visit: what happens here, and the one thing to do. */
export const StartScreen: React.FC<{ name: string; onAdd: () => void; onSamples: () => void }> = ({ name, onAdd, onSamples }) => (
  <Card className="pb-10 lg:pb-14">
    <EmptyState pose="hello" className="pb-10" title={`Hello ${name}, which exam is first?`} note="Add the subject and its notes, and its topics line up here in the order to learn them"
      action={<>
        <Button icon={Plus} onClick={onAdd}>Add your first subject</Button>
        <Button variant="secondary" onClick={onSamples}>Try sample subjects</Button>
      </>} />
    <ol aria-label="How it works" className="mx-auto grid w-fit sm:w-full sm:max-w-[640px] sm:grid-cols-3">
      {STEPS.map((step, i) => (
        <li key={step} className="relative flex items-center gap-3 py-2 text-[15px] text-muted sm:flex-col sm:py-0 sm:text-center">
          {i > 0 && <span aria-hidden="true" className="absolute bottom-[calc(50%+9px)] left-[5px] h-[calc(100%-18px)] w-0.5 bg-hollow/40 sm:bottom-auto sm:left-auto sm:right-[calc(50%+10px)] sm:top-[5px] sm:h-0.5 sm:w-[calc(100%-20px)]" />}
          <span aria-hidden="true" className="grid h-3 w-3 shrink-0 place-items-center">
            <span className={cn('rounded-full', i === 0 ? 'h-3 w-3 bg-here' : 'h-2.5 w-2.5 shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]')} />
          </span>
          {step}
        </li>
      ))}
    </ol>
  </Card>
);
