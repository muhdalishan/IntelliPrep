import React, { useState } from 'react';
import { Card, cn } from '../../components/UIComponents';

const OPTIONS = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'];
const RIGHT = 'O(1)';

/** One quiz question a visitor can answer without an account. */
export const TryQuestion: React.FC = () => {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Card className="px-5 py-9 lg:px-14 lg:py-14">
      <p className="text-muted lg:text-[19px]">A question from a Data Structures quiz</p>
      <h2 className="mb-8 mt-3 max-w-[20em] text-[28px] leading-[1.12] tracking-[-.02em] lg:mb-10 lg:text-[46px]">With a good hash function, how long does looking up a key take on average?</h2>
      <div role="group" aria-label="Options" className="grid grid-cols-2 justify-items-center gap-y-3 rounded-[72px] bg-tube p-4 lg:grid-cols-4 lg:rounded-[88px]">
        {OPTIONS.map(option => (
          <button key={option} type="button" aria-pressed={picked === option} onClick={() => setPicked(option)}
            className={cn('grid h-[116px] w-[116px] place-items-center rounded-full text-[19px] font-medium transition-[background-color,color,box-shadow] duration-200 ease-settle lg:h-36 lg:w-36 lg:text-[22px]',
              picked && option === RIGHT ? 'bg-done text-on'
                : picked === option ? 'bg-here text-on'
                  : cn('text-white shadow-[inset_0_0_0_4px_rgb(var(--done))]', picked ? 'opacity-50' : 'hover:shadow-[inset_0_0_0_9px_rgb(var(--done))]'))}>
            {option}
          </button>
        ))}
      </div>
      <p role="status" className="mt-7 min-h-[4.4em] max-w-[36em] text-[19px] sm:min-h-[3em]">
        {picked
          ? <><strong>{picked === RIGHT ? 'Correct.' : `Not quite, it is ${RIGHT}.`}</strong> The hash takes you straight to the right bucket, so the time does not grow with the number of keys.</>
          : <span className="text-muted">Pick an answer</span>}
      </p>
    </Card>
  );
};
