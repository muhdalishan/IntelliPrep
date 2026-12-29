import { useEffect, useState } from 'react';

// The map's colours as plain values. The downloaded picture is drawn outside the page, where the
// site's classes and colour names don't reach.

const NAMES = ['panel', 'ink', 'tube', 'done', 'here', 'hollow', 'soft', 'on'] as const;
export type Ink = Record<(typeof NAMES)[number], string>;

const read = () => {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(NAMES.map(n => [n, `rgb(${style.getPropertyValue(`--${n}`).trim().split(/\s+/).join(', ')})`])) as Ink;
};

export const useInk = () => {
  const [ink, setInk] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setInk(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return ink;
};
