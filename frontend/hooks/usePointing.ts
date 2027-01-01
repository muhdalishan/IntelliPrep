import { useCallback, useEffect, useRef, useState } from 'react';
import type { Part } from '../components/nova/conversation';
import { outlineOf, pageTitle, Pointed, pointedAt, pointingWords, snap } from '../components/nova/pointing';

// Follows the mouse (on a phone, the last touch) during a live talk, and remembers what it was on
// while the student spoke.

export type Outline = NonNullable<ReturnType<typeof outlineOf>>;

/**
 * The server hears the end of a sentence about half a second late. Something pointed at for less
 * than this was reached after the words were over, so it isn't what they meant.
 */
const SETTLED_MS = 700;
const LOOK_AGAIN_MS = 400; // the page can scroll or change under a still pointer

const same = (a: Outline | null, b: Outline | null) =>
  a === b || (!!a && !!b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height) < 1);

export const usePointing = (on: boolean) => {
  const [outline, setOutline] = useState<Outline | null>(null);
  const spot = useRef<{ x: number; y: number } | null>(null);
  const now = useRef<{ it: Pointed | null; since: number }>({ it: null, since: 0 });
  const meant = useRef<{ it: Pointed; x: number; y: number } | null>(null);
  const told = useRef('');

  const look = useCallback(() => {
    const it = spot.current && pointedAt(spot.current.x, spot.current.y);
    if (it?.key !== now.current.it?.key) now.current.since = Date.now();
    now.current.it = it;
    const next = it && outlineOf(it);
    setOutline(last => (same(last, next) ? last : next));
    return it && spot.current ? { it, ...spot.current } : null;
  }, []);

  useEffect(() => {
    if (!on) return;
    told.current = pointingWords(null, pageTitle()); // the call was opened with this page's title
    let waiting: number | undefined;
    const soon = () => { waiting ??= window.setTimeout(() => { waiting = undefined; look(); }, 50); };
    const follow = (e: PointerEvent) => {
      if (e.type === 'pointermove' && e.pointerType === 'touch') return;
      if (e.target instanceof Element && e.target.closest('[data-nova-ui]')) return;
      spot.current = { x: e.clientX, y: e.clientY };
      soon();
    };
    const timer = window.setInterval(look, LOOK_AGAIN_MS);
    document.addEventListener('pointermove', follow, { capture: true, passive: true });
    document.addEventListener('pointerdown', follow, { capture: true, passive: true });
    document.addEventListener('scroll', soon, { capture: true, passive: true });
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(waiting);
      document.removeEventListener('pointermove', follow, { capture: true });
      document.removeEventListener('pointerdown', follow, { capture: true });
      document.removeEventListener('scroll', soon, { capture: true });
      spot.current = null;
      meant.current = null;
      now.current = { it: null, since: 0 };
      setOutline(null);
    };
  }, [on, look]);

  /** The student started talking. */
  const begin = useCallback(() => { meant.current = look(); }, [look]);

  /** They finished: what they meant, or null when Ollie was already told. */
  const finish = useCallback((): Part[] | null => {
    const latest = look();
    if (latest && (!meant.current || Date.now() - now.current.since >= SETTLED_MS)) meant.current = latest;
    const { it: pointed = null, x = 0, y = 0 } = meant.current ?? {};
    const text = pointingWords(pointed, pageTitle());
    const key = pointed?.picture ? `${text} ${pointed.key}` : text;
    if (key === told.current) return null;
    told.current = key;
    const image = pointed?.picture?.isConnected ? snap(pointed.picture, x, y) : null;
    return [{ type: 'input_text', text }, ...(image ? [{ type: 'input_image' as const, image_url: image, detail: 'low' as const }] : [])];
  }, [look]);

  return { outline, begin, finish };
};
