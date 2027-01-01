import React, { useRef, useState } from 'react';
import { cn } from '../../components/UIComponents';
import type { DayUse } from '../../services/adminService';
import { count, money } from './money';

const dayName = (day: string) => new Date(`${day}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const requests = (n: number) => `${count(n)} request${n === 1 ? '' : 's'}`;

/** Dollars spent per day over two weeks; today is orange. The line on top reads out the day pointed at. */
export const DailyUse: React.FC<{ days: DayUse[]; tall?: boolean; className?: string }> = ({ days, tall, className }) => {
  const bars = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const [stop, setStop] = useState(days.length - 1);
  const last = days.length - 1;
  const most = Math.max(...days.map(d => d.cost_usd));
  if (!most) return <p className={cn('text-muted', className)}>Nothing spent in the last 14 days</p>;

  const peak = days.findIndex(d => d.cost_usd === most);
  const shown = at === null
    ? { cost: days.reduce((sum, d) => sum + d.cost_usd, 0), asked: days.reduce((sum, d) => sum + d.requests, 0), when: 'in 14 days' }
    : { cost: days[at].cost_usd, asked: days[at].requests, when: at === last ? 'today' : dayName(days[at].day) };
  // One Tab stop for the chart; the arrow keys go from day to day.
  const move = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: stop - 1, ArrowRight: stop + 1, Home: 0, End: last }[e.key];
    if (to === undefined || to < 0 || to > last) return;
    e.preventDefault();
    bars.current?.querySelectorAll('button')[to].focus();
  };

  return (
    <figure className={className}>
      <figcaption className="mb-2">
        <span className="font-medium">{money(shown.cost)}</span>
        <span className="ml-2 text-muted">{shown.when}, {requests(shown.asked)}</span>
      </figcaption>
      <div ref={bars} role="group" aria-label="Spending by day" onKeyDown={move} className={cn('flex h-40 items-stretch border-b border-line pt-6', tall && 'xl:h-64')} onPointerLeave={() => setAt(null)}>
        {days.map((d, i) => (
          <button key={d.day} type="button" tabIndex={i === stop ? 0 : -1} aria-label={`${i === last ? 'Today' : dayName(d.day)}, ${money(d.cost_usd)}, ${requests(d.requests)}`}
            onPointerEnter={() => setAt(i)} onFocus={() => { setAt(i); setStop(i); }} onBlur={() => setAt(null)} onClick={() => setAt(i)}
            className="flex min-w-0 flex-1 items-end justify-center rounded-t-[4px]">
            <span className={cn('relative w-3/5 max-w-4 rounded-t-[4px] transition-opacity', i === last ? 'bg-here' : 'bg-mid', at !== null && at !== i && 'opacity-50')} style={{ height: d.cost_usd ? `max(${d.cost_usd / most * 100}%, 3px)` : 0 }}>
              {i === peak && <span className="absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap pb-1 text-[14px] leading-none text-muted">{money(most)}</span>}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[15px] text-muted" aria-hidden="true"><span>{dayName(days[0].day)}</span><span>Today</span></div>
    </figure>
  );
};
