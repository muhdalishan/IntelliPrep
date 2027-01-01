import { useEffect, useRef, useState } from 'react';
import type { Live } from '../../hooks/useLive';
import type { Nova } from '../../hooks/useNova';
import type { OwlPose } from '../Owl';

/** The owl's pose for what Ollie is doing, or undefined when it is doing nothing in particular. */
export const useFace = ({ messages, thinking, listening }: Nova, live: Live): OwlPose | undefined => {
  const last = messages[messages.length - 1];
  // An answer kept from before a reload may have been cut off; it isn't still being written.
  const kept = useRef(last?.id);
  const fresh = last?.role === 'assistant' && last.id !== kept.current;
  // Receipts, even an empty list, arrive only with the finished answer.
  const writing = fresh && !last.receipts;
  const failed = fresh && (!!last.failed || !!last.receipts?.some(r => r.kind === 'warning'));
  const finished = fresh && !failed && last.receipts?.some(r => r.kind !== 'source') ? last.id : undefined;

  const [cheering, setCheering] = useState(false);
  useEffect(() => {
    if (!finished) return;
    setCheering(true);
    const timer = window.setTimeout(() => setCheering(false), 2800);
    return () => { window.clearTimeout(timer); setCheering(false); };
  }, [finished]);

  if (live.phase === 'connecting') return 'thinking';
  if (live.phase === 'failed') return 'oops';
  if (live.phase === 'live') return live.moment.mode === 'speaking' ? 'talking' : live.moment.mode === 'thinking' ? 'thinking' : 'listening';
  if (thinking) return 'thinking';
  if (listening) return 'listening';
  if (writing) return 'talking';
  if (failed) return 'oops';
  return cheering ? 'celebrating' : undefined;
};
