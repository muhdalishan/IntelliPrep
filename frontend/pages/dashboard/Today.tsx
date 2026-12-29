import React from 'react';
import { ArrowRight } from 'lucide-react';

export interface TodayItem { key: string; title: string; detail: string; action: string; go: () => void }

/** The next few things worth doing, each one tap away. */
export const Today: React.FC<{ items: TodayItem[] }> = ({ items }) => (
  <section aria-labelledby="today-title" className="mt-8">
    <h2 id="today-title" className="mb-2">Today</h2>
    <ul>
      {items.map(item => (
        <li key={item.key} className="border-t border-line first:border-0">
          <button type="button" onClick={item.go} className="group flex w-full items-center gap-5 rounded-item py-4 text-left">
            <span className="min-w-0 flex-1">
              <span className="block font-medium [overflow-wrap:anywhere]">{item.title}</span>
              <span className="block text-[16px] text-muted">{item.detail}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2 font-medium">
              {item.action}<ArrowRight className="h-5 w-5 transition-transform duration-150 ease-settle group-hover:translate-x-[3px]" strokeWidth={1.75} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  </section>
);
