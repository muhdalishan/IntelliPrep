import React from 'react';
import { cn } from '../UIComponents';

/** A short either-or choice in a tube, as a radio group. */
export function ScopeTube<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void; label: string }) {
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (options.findIndex(o => o.id === value) + step + options.length) % options.length;
    onChange(options[next].id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={move} className="flex w-fit rounded-full bg-tube p-1">
      {options.map(option => (
        <button key={option.id} type="button" role="radio" aria-checked={option.id === value} tabIndex={option.id === value ? 0 : -1} onClick={() => onChange(option.id)}
          className={cn('h-10 whitespace-nowrap rounded-full px-4 text-[16px] transition-colors duration-200 focus-visible:outline-offset-[-3px] focus-visible:outline-white', option.id === value ? 'bg-here font-medium text-on' : 'text-soft hover:text-white')}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
