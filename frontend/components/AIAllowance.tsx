import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch, API_WRITE_EVENT } from '../services/apiClient';

interface Allowance {
  used: number;
  budget: number;
  /** Share still left today, 0 to 1. */
  left: number;
  /** Extra tokens from an admin, for when the day's amount runs out. */
  bonus: number;
  /** An admin paused AI on this account. */
  paused: boolean;
}

/** How much of today's AI allowance is left, in the sidebar. Hidden until it loads. */
export const AIAllowance: React.FC = () => {
  const { pathname } = useLocation();
  const [allowance, setAllowance] = useState<Allowance | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const load = () => apiFetch<Allowance>('/auth/ai-allowance').then(setAllowance).catch(() => {});
    // AI requests are POSTs; check again shortly after one finishes.
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(load, 1500); };
    load();
    window.addEventListener(API_WRITE_EVENT, soon);
    return () => { window.clearTimeout(timer); window.removeEventListener(API_WRITE_EVENT, soon); };
  }, [pathname]);

  if (!allowance) return null;
  const percent = Math.round(allowance.left * 100);
  return (
    <div
      className="px-3 py-3 text-[15px] text-soft"
      title="Quizzes, summaries, Nova and other AI features share a daily allowance. It resets at midnight (Pakistan time)."
    >
      <div className="flex justify-between" role="meter" aria-label="AI allowance left today" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span>{allowance.paused ? 'AI is paused' : 'AI left today'}</span>
        <span className={percent <= 10 ? 'text-here' : undefined}>{allowance.paused ? '' : `${percent}%`}</span>
      </div>
      {percent === 0 && <p className="mt-1 text-here">{allowance.paused ? 'Contact your IntelliPrep admin' : 'Used up. Resets at midnight'}</p>}
    </div>
  );
};
