import React, { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../UIComponents';

/** One line of a list that opens to show the rest about it. `action` stays in reach either way. */
export const ExpandRow: React.FC<{
  title: React.ReactNode;
  note?: React.ReactNode;
  /** A figure or word at the end of the line. */
  aside?: React.ReactNode;
  action?: React.ReactNode;
  defaultOpen?: boolean;
  onOpen?: () => void;
  children: React.ReactNode;
}> = ({ title, note, aside, action, defaultOpen = false, onOpen, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <li className="border-t border-line first:border-0">
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-item py-3 text-left">
          <ChevronRight aria-hidden="true" className={cn('h-[18px] w-[18px] shrink-0 text-muted transition-transform duration-200', open && 'rotate-90')} strokeWidth={1.75} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium [overflow-wrap:anywhere]">{title}</span>
            {note && <span className="block text-[15px] text-muted">{note}</span>}
            {/* Beside it there is no room on a phone. */}
            {aside && <span className="block text-[15px] tabular-nums text-muted sm:hidden">{aside}</span>}
          </span>
          {aside && <span className="shrink-0 text-[15px] tabular-nums text-muted max-sm:hidden">{aside}</span>}
        </button>
        {action}
      </div>
      {open && <div id={id} className="pb-5 pl-[30px]">{children}</div>}
    </li>
  );
};
