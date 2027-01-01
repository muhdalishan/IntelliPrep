import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch, API_WRITE_EVENT } from '../services/apiClient';

// The server also sends the amounts in dollars. Students only see the share, so they aren't used here.
interface Allowance {
  /** Share still left today, 0 to 1. */
  left: number;
  /** An admin paused AI on this account. */
  paused: boolean;
}

/** How much of today's AI allowance is left, kept up to date as it is used. Null until it loads. */
export const useAIAllowance = () => {
  const { pathname } = useLocation();
  const [allowance, setAllowance] = useState<Allowance | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const load = () => apiFetch<Allowance>('/auth/ai-allowance').then(setAllowance).catch(() => { /* Only a hint: keep the last answer and ask again after the next request. */ });
    // AI requests are POSTs; check again shortly after one finishes.
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(load, 1500); };
    load();
    window.addEventListener(API_WRITE_EVENT, soon);
    return () => { window.clearTimeout(timer); window.removeEventListener(API_WRITE_EVENT, soon); };
  }, [pathname]);

  return allowance && { paused: allowance.paused, percent: Math.ceil(allowance.left * 100) };
};
