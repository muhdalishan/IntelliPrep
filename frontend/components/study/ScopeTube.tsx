import React from 'react';
import { cn, SEGMENT } from '../UIComponents';

/** A short either-or choice in one slim row, as a radio group. */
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
    <div role="radiogroup" aria-label={label} onKeyDown={move} className={SEGMENT.bar}>
      {options.map(option => (
        <button key={option.id} type="button" role="radio" aria-checked={option.id === value} tabIndex={option.id === value ? 0 : -1} onClick={() => onChange(option.id)}
          className={cn(SEGMENT.item, 'px-3 text-[15px]', option.id === value ? SEGMENT.on : SEGMENT.off)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
