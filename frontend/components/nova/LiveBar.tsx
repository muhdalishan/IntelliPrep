import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { Live } from '../../hooks/useLive';
import type { Outline } from '../../hooks/usePointing';
import { cn, IconButton } from '../UIComponents';
import { captionLine } from './conversation';

const MODE = { listening: 'listening', thinking: 'thinking', speaking: 'speaking' };
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

const useNow = (every: number, on: boolean) => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(timer);
  }, [every, on]);
  return now;
};

/** The live talk, beside the owl or at the top of the chat: how it is going, and the way out. */
export const LiveBar: React.FC<{ live: Live; name: string; floating?: boolean }> = ({ live, name, floating }) => {
  const { phase, message, moment, startedAt } = live;
  const now = useNow(250, phase === 'live');
  const talking = phase === 'live';
  const over = phase === 'ended' || phase === 'failed';
  const caption = moment.failed ? 'That didn’t come through. Say it again' : captionLine(moment.caption, Math.max(0, now - moment.since) / 1000);

  return (
    <div role="group" aria-label={`Live with ${name}`} data-nova-ui className={cn(
      'text-ink',
      floating
        ? 'animate-in fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom)+var(--dock,0px))] right-[104px] z-[115] w-[min(320px,calc(100vw-120px))] rounded-[22px] bg-panel p-2 pl-4 shadow-[0_8px_28px_rgba(0,0,0,.22)] motion-reduce:animate-none dark:shadow-[0_0_0_1px_rgb(var(--line)),0_8px_28px_rgba(0,0,0,.4)] lg:bottom-[calc(1.5rem+var(--dock,0px))] lg:right-[164px]'
        : 'mx-4 mb-1 rounded-[22px] bg-field p-2 pl-4',
    )}>
      <p role="status" className="sr-only">{phase === 'connecting' ? `Calling ${name}` : talking ? `Live. ${name} is listening` : ''}</p>
      {over ? (
        <div className="flex items-start gap-1">
          <p role={phase === 'failed' ? 'alert' : 'status'} className="min-w-0 flex-1 py-2 text-[16px] leading-snug">{message}</p>
          {phase === 'failed' && <IconButton size="sm" label="Try again" icon={RotateCcw} onClick={() => { void live.start(); }} />}
          <IconButton size="sm" label="Dismiss" icon={X} onClick={() => live.stop()} />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', talking ? 'bg-here' : 'bg-hollow', phase === 'connecting' && 'animate-pulse motion-reduce:animate-none')} />
            <p className="min-w-0 flex-1 truncate"><span className="font-medium">{talking ? 'Live' : 'Calling'}</span>{talking && <span className="text-muted">, {MODE[moment.mode]}</span>}</p>
            {talking && <span className="text-[15px] tabular-nums text-muted">{clock(Math.max(0, now - startedAt))}</span>}
            <IconButton size="sm" label="End live" icon={X} onClick={() => live.stop()} />
          </div>
          {talking && <p className={cn('truncate pb-1.5 pr-2 text-[15px]', caption ? 'text-ink' : 'text-muted')}>{caption || 'Point at something and ask'}</p>}
        </>
      )}
    </div>
  );
};

/** A soft line around what the student points at. */
export const PointRing: React.FC<Outline> = ({ x, y, width, height }) => (
  <span aria-hidden="true" data-nova-ui
    className="pointer-events-none fixed left-0 top-0 z-[114] rounded-[14px] shadow-[0_0_0_2px_rgb(var(--here)/.7)] transition-[transform,width,height] duration-150 ease-out motion-reduce:transition-none"
    style={{ transform: `translate(${x - 6}px, ${y - 6}px)`, width: width + 12, height: height + 12 }} />
);
