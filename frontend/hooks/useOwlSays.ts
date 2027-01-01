import { useEffect, useSyncExternalStore } from 'react';
import type { OwlPose } from '../components/Owl';

// The owl stands at the bottom right of every signed-in page and opens Ollie. A page can give it one
// short thing to say, with a button: the student's next step.

export interface OwlSays {
  pose?: OwlPose;
  /** One short sentence, no full stop. */
  text: string;
  action?: { label: string; run: () => void };
}

let current: OwlSays | null = null;
const views = new Set<() => void>();
const set = (says: OwlSays | null) => { current = says; views.forEach(update => update()); };

/** For pages: what the owl says while this page is open. Null keeps it quiet. */
export const useOwlSays = (says: OwlSays | null) => {
  const key = says ? `${says.pose}|${says.text}|${says.action?.label}` : '';
  useEffect(() => {
    if (!says) return;
    set(says);
    return () => { if (current === says) set(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words decide; the button's function may be new on every render
  }, [key]);
};

/** For the owl itself. */
export const useOwlLine = () => useSyncExternalStore(fn => { views.add(fn); return () => { views.delete(fn); }; }, () => current);
