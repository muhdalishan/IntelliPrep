import React, { useState } from 'react';
import { cn } from '../../components/UIComponents';
import type { DayUse } from '../../services/adminService';

export const count = (n: number) => n.toLocaleString('en');
const dayName = (day: string) => new Date(`${day}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** Credits used per day over two weeks; today is orange. */
export const DailyUse: React.FC<{ days: DayUse[]; className?: string }> = ({ days, className }) => {
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(...days.map(d => d.credits));
  if (!most) return <p className={cn('py-6 text-muted', className)}>No AI use in the last 14 days</p>;
  const shown = days[at ?? days.length - 1];
  return (
    <figure className={className}>
      <figcaption className="mb-4" aria-live="polite">
        <span className="text-[20px] font-medium tabular-nums">{count(shown.credits)} credits</span>
        <span className="ml-2 text-muted">{at === null || at === days.length - 1 ? 'today' : dayName(shown.day)}, {count(shown.requests)} request{shown.requests === 1 ? '' : 's'}</span>
      </figcaption>
      <div className="flex h-40 items-stretch border-b border-line" onPointerLeave={() => setAt(null)}>
        {days.map((d, i) => (
          <button key={d.day} type="button" aria-label={`${dayName(d.day)}, ${count(d.credits)} credits`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}
            className="flex min-w-0 flex-1 items-end justify-center rounded-t-[8px]">
            <span className={cn('w-[62%] max-w-7 rounded-t-[4px] transition-opacity', i === days.length - 1 ? 'bg-here' : 'bg-mid', at !== null && at !== i && 'opacity-50')} style={{ height: d.credits ? `max(${d.credits / most * 100}%, 4px)` : 0 }} />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[15px] text-muted" aria-hidden="true"><span>{dayName(days[0].day)}</span><span>Today</span></div>
    </figure>
  );
};
