import React, { useEffect } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './UIComponents';

export interface DockItem { id: string; label: string; icon: LucideIcon }

/** The open subject's 5 sections, floating calmly at the bottom centre. Give it to AppShell as `dock`. */
export const SectionDock: React.FC<{ items: DockItem[]; value: string; onChange: (id: string) => void; label: string }> = ({ items, value, onChange, label }) => {
  // Nova's button reads this on phones, so it stands above the dock and not on it.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--dock', '4.5rem');
    return () => { root.style.removeProperty('--dock'); };
  }, []);
  return (
    <nav
      aria-label={label}
      className="flex w-full max-w-full rounded-full border border-line/60 bg-tube p-1.5 shadow-[0_8px_28px_rgba(0,0,0,.28)] sm:w-auto sm:gap-1 lg:max-xl:mr-20"
    >
      {items.map(({ id, label: name, icon: Icon }) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            title={name}
            aria-label={name}
            aria-current={on ? 'page' : undefined}
            onClick={() => onChange(id)}
            className={cn(
              'relative flex h-[50px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full px-1 text-[11px] leading-none transition-colors duration-200 focus-visible:outline-offset-[-3px] focus-visible:outline-white sm:px-4 sm:text-[13px] xl:h-11 xl:px-5 xl:text-[16px]',
              on ? 'bg-here font-medium text-on' : 'text-soft hover:bg-white/5 hover:text-white',
            )}
          >
            <Icon className="h-[19px] w-[19px] shrink-0 xl:hidden" strokeWidth={1.75} aria-hidden="true" />
            <span>{name}</span>
          </button>
        );
      })}
    </nav>
  );
};
