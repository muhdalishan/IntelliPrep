import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cn } from './UIComponents';

export interface TubeTopic {
  name: string;
  /** done: learned. next: do this one now. ahead: still to come. */
  state: 'done' | 'next' | 'ahead';
}

const SAY = { done: 'learned', next: 'up next', ahead: 'not learned yet' };

/** Points along a tube that folds back on itself when it runs out of width. */
const layout = (count: number, width: number, big: boolean) => {
  const thick = big ? 92 : 60, gap = big ? 150 : 94, room = big ? 100 : 58;
  const perRow = Math.max(3, Math.floor((width - thick) / room) + 1);
  const rows = Math.max(1, Math.ceil(count / perRow));
  const bend = gap / 2, left = rows > 1 ? bend + thick / 2 : thick / 2, right = width - left;
  let y = thick / 2, d = `M${thick / 2} ${y}`;
  const parts: { length: number; at: (s: number) => [number, number] }[] = [];
  let x = thick / 2;
  for (let row = 0; row < rows; row++) {
    const ltr = row % 2 === 0, last = row === rows - 1;
    const end = ltr ? (last ? width - thick / 2 : right) : (last ? thick / 2 : left);
    const from = x, rowY = y;
    parts.push({ length: Math.abs(end - from), at: s => [from + Math.sign(end - from) * s, rowY] });
    d += `H${end}`;
    x = end;
    if (!last) {
      const cy = y + bend, side = ltr ? 1 : -1;
      parts.push({ length: Math.PI * bend, at: s => [end + side * Math.sin(s / bend) * bend, cy - Math.cos(s / bend) * bend] });
      y += gap;
      d += `A${bend} ${bend} 0 0 ${ltr ? 1 : 0} ${end} ${y}`;
    }
  }
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const points = Array.from({ length: count }, (_, i) => {
    let s = count === 1 ? 0 : (total * i) / (count - 1);
    for (const [k, part] of parts.entries()) {
      if (s <= part.length + 0.01 || k === parts.length - 1) return part.at(Math.min(s, part.length));
      s -= part.length;
    }
    return [x, y] as [number, number];
  });
  return { d, thick, points, height: y + thick / 2 };
};

/** A subject as one tube: a circle per topic, and the exam date at the end. */
export const Tube: React.FC<{
  topics: TubeTopic[];
  /** The exam date, as an ISO date. Left out, the tube ends at the last topic. */
  examDate?: string | null;
  onPick?: (topic: TubeTopic, index: number) => void;
  big?: boolean;
  label: string;
  className?: string;
}> = ({ topics, examDate, onPick, big = false, label, className }) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const date = examDate ? new Date(`${examDate.slice(0, 10)}T00:00`) : null;
  const count = topics.length + (date ? 1 : 0);
  const { d, thick, points, height } = useMemo(() => layout(Math.max(1, count), Math.max(width, 200), big), [count, width, big]);
  const end = points[points.length - 1];
  return (
    <div ref={box} className={cn('w-full', className)} style={{ minHeight: thick }}>
      {width > 0 && (
        <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="block overflow-visible" role="group" aria-label={label}>
          <path d={d} fill="none" strokeWidth={thick} strokeLinecap="round" className="stroke-tube" />
          {topics.map((topic, i) => {
            const [cx, cy] = points[i];
            const next = topic.state === 'next';
            const act = () => onPick?.(topic, i);
            return (
              <g key={`${topic.name}-${i}`} className={cn('group outline-none', onPick && 'cursor-pointer')}
                {...(onPick ? { role: 'button', tabIndex: 0, 'aria-label': `${topic.name}, ${SAY[topic.state]}`, onClick: act, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } } } : {})}>
                <title>{`${topic.name}, ${SAY[topic.state]}`}</title>
                {next && <circle cx={cx} cy={cy} r={thick * .62} className="fill-tube" />}
                <circle cx={cx} cy={cy} r={thick * (next ? .47 : .32)} strokeWidth={3}
                  className={cn('transition-[stroke-width] duration-150 group-focus-visible:stroke-[9]', onPick && 'group-hover:stroke-[9]', { done: 'fill-done stroke-done', next: 'fill-here stroke-here', ahead: 'fill-tube stroke-hollow' }[topic.state])} />
              </g>
            );
          })}
          {date && (
            <g className="pointer-events-none" textAnchor="middle">
              <circle cx={end[0]} cy={end[1]} r={thick * .43} fill="#fff" />
              <text x={end[0]} y={end[1] - 1} fontSize={thick * .29} className="fill-on font-medium">{date.getDate()}</text>
              <text x={end[0]} y={end[1] + thick * .21} fontSize={thick * .22} className="fill-on">{date.toLocaleDateString('en-GB', { month: 'short' })}</text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
};
