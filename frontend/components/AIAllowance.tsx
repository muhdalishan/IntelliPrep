import React from 'react';
import { useAIAllowance } from '../hooks/useAIAllowance';

/** How much of today's AI allowance is left, in the sidebar. Hidden until it loads. */
export const AIAllowance: React.FC = () => {
  const allowance = useAIAllowance();
  if (!allowance) return null;
  const { percent } = allowance;
  return (
    <div
      className="px-3 py-3 text-[15px] text-soft"
      title="Quizzes, summaries, Ollie and other AI features share a daily allowance. It resets at midnight (Pakistan time)."
    >
      <div className="flex justify-between" role="meter" aria-label="AI allowance left today" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span>{allowance.paused ? 'AI is paused' : 'AI left today'}</span>
        <span className={percent <= 10 ? 'text-here' : undefined}>{allowance.paused ? '' : `${percent}%`}</span>
      </div>
      {(allowance.paused || percent === 0) && <p className="mt-1 text-here">{allowance.paused ? 'Contact your IntelliPrep admin' : 'Used up. Resets at midnight'}</p>}
    </div>
  );
};
