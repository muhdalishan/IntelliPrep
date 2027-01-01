import React from 'react';
import { cn } from './UIComponents';

/** The open subject's sections: across the page on phones, at the right of the title on wider screens. Give it to AppShell as `dock`. */
export const SectionDock: React.FC<{ items: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }> = ({ items, value, onChange, label }) => (
  <nav
    aria-label={label}
    className="flex w-full rounded-full bg-wash p-0.5 lg:w-auto"
  >
    {items.map(({ id, label: name }) => {
      const on = id === value;
      return (
        <button
          key={id}
          type="button"
          aria-current={on ? 'page' : undefined}
          onClick={() => onChange(id)}
          className={cn(
            'h-10 min-w-0 flex-auto whitespace-nowrap rounded-full px-2 text-[15px] transition-colors duration-200 focus-visible:outline-offset-[-3px] lg:h-9 lg:px-4',
            on ? 'bg-here font-medium text-on' : 'text-muted hover:text-ink',
          )}
        >
          {name}
        </button>
      );
    })}
  </nav>
);
