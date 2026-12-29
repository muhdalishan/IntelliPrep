import { useEffect, useRef } from 'react';

/** Brings the top of a panel back into view when its content is swapped for the next question or the results. */
export const useStartInView = (step: unknown) => {
  const top = useRef<HTMLDivElement>(null);
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  }, [step]);
  return top;
};
