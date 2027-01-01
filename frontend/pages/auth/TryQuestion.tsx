import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Card, cn } from '../../components/UIComponents';

const OPTIONS = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'];
const RIGHT = 'O(1)';

/** One quiz question a visitor can answer without an account. */
export const TryQuestion: React.FC = () => {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Card className="lg:p-10">
      <p className="text-muted">Try a question from a Data Structures quiz</p>
      <h2 className="mb-6 mt-2 max-w-[30em] text-[22px] leading-[1.3] lg:text-[26px]">With a good hash function, how long does looking up a key take on average?</h2>
      <div role="group" aria-label="Options" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {OPTIONS.map(option => {
          const right = Boolean(picked) && option === RIGHT, wrong = picked === option && !right;
          return (
            <button key={option} type="button" aria-pressed={picked === option} onClick={() => setPicked(option)}
              className={cn('flex h-12 items-center justify-between gap-2 rounded-card px-4 text-left transition-[background-color,box-shadow] duration-150',
                right ? 'bg-wash font-medium shadow-[inset_0_0_0_1.5px_rgb(var(--ink))]' : wrong ? 'bg-wash shadow-[inset_0_0_0_1.5px_rgb(var(--hereink))]' : 'bg-wash hover:bg-hollow/20')}>
              {option}
              {right && <Check className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />}
              {wrong && <X className="h-[18px] w-[18px] text-hereink" strokeWidth={2} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p role="status" className="mt-5 min-h-[6em] max-w-[44em] sm:min-h-[3em]">
        {picked
          ? <><strong>{picked === RIGHT ? 'Correct.' : `Not quite, it is ${RIGHT}.`}</strong> The hash takes you straight to the right bucket, so the time does not grow with the number of keys.</>
          : <span className="text-muted">Pick an answer</span>}
      </p>
    </Card>
  );
};
