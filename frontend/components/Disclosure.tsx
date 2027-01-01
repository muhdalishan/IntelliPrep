import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './UIComponents';

/** A labelled row that opens to show more. `status` says what is inside while it is closed. */
export const Disclosure: React.FC<{ label: string; status?: string; defaultOpen?: boolean; className?: string; children: React.ReactNode }> = ({ label, status, defaultOpen = false, className, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const body = useId();
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} aria-controls={open ? body : undefined} onClick={() => setOpen(!open)}
        className="flex min-h-[52px] w-full items-center gap-4 rounded-item py-2 text-left">
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block">{label}</span>
          {status && !open && <span className="mt-0.5 block text-[15px] text-muted">{status}</span>}
        </span>
        <ChevronDown className={cn('h-[18px] w-[18px] shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && <div id={body}>{children}</div>}
    </div>
  );
};
