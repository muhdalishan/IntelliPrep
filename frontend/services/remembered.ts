import { API_WRITE_EVENT, DEV_STUDENT_KEY } from './apiClient';

const PREFIX = 'ip_page_';
const OLDEST_MS = 12 * 60 * 60_000;
/** The browser gives a site about 5 MB for this, and Ollie's chat needs some of it. */
const LARGEST = 200_000;

/** Whose page this is, so a shared computer never shows another student's answers. */
export const owner = () => localStorage.getItem('ip_owner') ?? localStorage.getItem(DEV_STUDENT_KEY) ?? '';
const nameOf = (key: string) => `${PREFIX}${owner()}_${key}`;

const read = <T>(key: string): T | undefined => {
  try {
    const kept = JSON.parse(sessionStorage.getItem(nameOf(key)) ?? 'null') as { at: number; value: T } | null;
    return kept && Date.now() - kept.at < OLDEST_MS ? kept.value : undefined;
  } catch { return undefined; }
};

const write = (key: string, value: unknown) => {
  const name = nameOf(key);
  try {
    const text = JSON.stringify({ at: Date.now(), value });
    if (text.length <= LARGEST) sessionStorage.setItem(name, text);
    else sessionStorage.removeItem(name);
  } catch { sessionStorage.removeItem(name); /* full: an older answer must not stay */ }
};

interface Options {
  /** Also keep the answer through a refresh, until the tab closes or the student signs out. Not for secrets. */
  key?: string;
  /** Within this time, a second question gets the same answer instead of asking the server again. */
  freshMs?: number;
}

/**
 * What the server last said, per subject or other id. `last(id)` is shown at once while `ask(id)`
 * gets a fresh answer. After something is deleted, nothing old is shown.
 */
export const rememberedBy = <T>(fetcher: (id: string) => Promise<T>, { key, freshMs = 0 }: Options = {}) => {
  const asked = new Map<string, { at: number; answer: Promise<T> }>();
  const known = new Map<string, T>();
  const stored = (id: string) => `${key}_${id}`;
  let trustStored = true;
  window.addEventListener(API_WRITE_EVENT, event => {
    // Something was saved: whatever was asked before that may be out of date.
    asked.clear();
    if ((event as CustomEvent<string | undefined>).detail !== 'DELETE') return;
    known.clear();
    trustStored = false;
    if (key) Object.keys(sessionStorage).filter(k => k.startsWith(nameOf(`${key}_`))).forEach(k => sessionStorage.removeItem(k));
  });
  const ask = (id = ''): Promise<T> => {
    const before = asked.get(id);
    if (before && Date.now() - before.at < freshMs) return before.answer;
    const mine = { at: Date.now(), answer: fetcher(id) };
    asked.set(id, mine);
    mine.answer.then(value => {
      if (asked.get(id) !== mine) return;
      mine.at = Date.now();
      known.set(id, value);
      if (key) write(stored(id), value);
    }, () => { if (asked.get(id) === mine) asked.delete(id); });
    return mine.answer;
  };
  const last = (id = ''): T | undefined => {
    if (!known.has(id) && key && trustStored) {
      const value = read<T>(stored(id));
      if (value !== undefined) known.set(id, value);
    }
    return known.get(id);
  };
  return { ask, last };
};

/** The same for one answer that several parts of a page need at once: they share one request. */
export const remembered = <T>(fetcher: () => Promise<T>, options?: Options) => {
  const { ask, last } = rememberedBy(fetcher, { freshMs: 2_000, ...options });
  return { ask: () => ask(), last: () => last() };
};
