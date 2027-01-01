import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cn } from './UIComponents';

export interface TubeTopic {
  name: string;
  /** done: learned. next: do this one now. ahead: still to come. */
  state: 'done' | 'next' | 'ahead';
}

const SAY = { done: 'learned', next: 'up next', ahead: 'not learned yet' };

// The dots are small, so each has an unseen circle of this radius that takes the click.
const HIT = 14;
const EDGE = 7;
/** Clear space between a dot and the line on each side of it. */
const AIR = 3;
/** Room at the end of the line for the exam date. */
const DATE_ROOM = 92;

/** Points along a line that folds back on itself when it runs out of width. */
const layout = (count: number, width: number, big: boolean, tail: number) => {
  const gap = big ? 48 : 36, room = big ? 44 : 30;
  const bend = gap / 2, far = width - EDGE, right = far - bend, left = EDGE + bend;
  const lengthOf = (rows: number) => rows === 1
    ? far - EDGE - tail
    : 2 * (right - EDGE) - tail + (rows - 2) * (right - left) + (rows - 1) * Math.PI * bend;
  let rows = 1;
  while (lengthOf(rows) < (count - 1) * room) rows++;
  let x = EDGE, y = HIT, d = `M${x} ${y}`;
  const parts: { length: number; at: (s: number) => [number, number] }[] = [];
  for (let row = 0; row < rows; row++) {
    const ltr = row % 2 === 0, last = row === rows - 1;
    const end = ltr ? (last ? far - tail : right) : (last ? EDGE + tail : left);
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
  return { d, points, height: y + HIT, endsLeft: rows % 2 === 0 };
};

/** A subject as one thin line: a small dot per topic, and the exam date at the end. */
export const Tube: React.FC<{
  topics: TubeTopic[];
  /** The exam date, as an ISO date. Left out, the line ends at the last topic. */
  examDate?: string | null;
  onPick?: (topic: TubeTopic, index: number) => void;
  big?: boolean;
  label: string;
  className?: string;
}> = ({ topics, examDate, onPick, big = false, label, className }) => {
  const box = useRef<HTMLDivElement>(null);
  const gaps = useId();
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const date = examDate ? new Date(`${examDate.slice(0, 10)}T00:00`) : null;
  const tail = date ? DATE_ROOM : 0;
  const count = topics.length + (date ? 1 : 0);
  const { d, points, height, endsLeft } = useMemo(() => layout(Math.max(1, count), Math.max(width, 200), big, tail), [count, width, big, tail]);
  const radius = (state: TubeTopic['state']) => (state === 'next' ? 6 : big ? 5 : 4.5);
  return (
    <div ref={box} className={cn('w-full', className)} style={{ minHeight: HIT * 2 }}>
      {width > 0 && (
        <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="block overflow-visible" role="group" aria-label={label}>
          {/* The line stops short of each dot, so hollow dots stay empty on any background. */}
          <mask id={gaps} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <rect width={width} height={height} fill="#fff" />
            {topics.map((topic, i) => <circle key={i} cx={points[i][0]} cy={points[i][1]} r={radius(topic.state) + AIR} fill="#000" />)}
          </mask>
          {count > 1 && <path d={d} fill="none" strokeWidth={2} mask={`url(#${gaps})`} className="stroke-hollow/40" />}
          {topics.map((topic, i) => {
            const [cx, cy] = points[i];
            const act = () => onPick?.(topic, i);
            return (
              <g key={`${topic.name}-${i}`} className={cn('group outline-none', onPick && 'cursor-pointer')}
                {...(onPick ? { role: 'button', tabIndex: 0, 'aria-label': `${topic.name}, ${SAY[topic.state]}`, onClick: act, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } } } : {})}>
                <title>{`${topic.name}, ${SAY[topic.state]}`}</title>
                <circle cx={cx} cy={cy} r={HIT} fill="transparent" />
                <circle cx={cx} cy={cy} r={11} strokeWidth={2}
                  className={cn('fill-transparent stroke-transparent transition-[fill] duration-150 group-focus-visible:stroke-hereink', onPick && 'group-hover:fill-hollow/20')} />
                <circle cx={cx} cy={cy} r={topic.state === 'ahead' ? radius(topic.state) - .75 : radius(topic.state)} strokeWidth={1.5}
                  className={{ done: 'fill-ink', next: 'fill-here', ahead: 'fill-transparent stroke-hollow' }[topic.state]} />
              </g>
            );
          })}
          {date && (
            <text x={endsLeft ? 0 : width} y={height - HIT + 5} textAnchor={endsLeft ? 'start' : 'end'} fontSize={15} className="pointer-events-none fill-muted">
              Exam {date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </text>
          )}
        </svg>
      )}
    </div>
  );
};
