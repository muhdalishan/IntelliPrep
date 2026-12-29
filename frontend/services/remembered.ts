import { API_WRITE_EVENT } from './apiClient';

/**
 * An answer several parts of a page need at once. They share one request instead of each sending
 * their own, and `last()` is what the server said before, to show while a fresh answer comes.
 * Kept only while the page is open; signing out reloads it.
 */
export const remembered = <T>(fetcher: () => Promise<T>) => {
  const FRESH_MS = 2_000;
  let asked: { at: number; answer: Promise<T> } | null = null;
  let known: T | undefined;
  // Something was saved: whatever was asked before that may be out of date.
  window.addEventListener(API_WRITE_EVENT, () => { asked = null; });
  const ask = (): Promise<T> => {
    if (asked && Date.now() - asked.at < FRESH_MS) return asked.answer;
    const answer = fetcher();
    const mine = { at: Date.now(), answer };
    asked = mine;
    answer.then(value => { if (asked === mine) { known = value; mine.at = Date.now(); } }, () => { if (asked === mine) asked = null; });
    return answer;
  };
  return { ask, last: () => known };
};
