import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { apiFetch, API_WRITE_EVENT } from '../services/apiClient';

interface Allowance {
  used: number;
  budget: number;
  /** Share still left today, 0 to 1. */
  left: number;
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
  const bar = percent > 30 ? 'bg-primary-500' : percent > 10 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <div
      className="px-2.5 py-1"
      title="Quizzes, summaries, Nova and other AI features share a daily allowance. It resets at midnight (Pakistan time)."
    >
      <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
        <span className="flex items-center gap-1"><Sparkles className="h-3 w-3" /> AI left today</span>
        <span className="font-medium tabular-nums text-gray-700 dark:text-gray-300">{percent}%</span>
      </div>
      <div
        className="mt-1 h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10"
        role="meter"
        aria-label="AI allowance left today"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${percent}%` }} />
      </div>
      {percent === 0 && <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">Used up. Resets at midnight.</p>}
    </div>
  );
};
