import React from 'react';
import { cn } from './UIComponents';

/** The night owl. Takes the text colour. */
export const Mark: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 192 216" className={cn('h-8 w-auto shrink-0', className)} fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M0 0L96 48L192 0V120A96 96 0 0 1 96 216H0ZM28.1 68.9A38 38 0 1 0 88 98.900ZM163.9 68.9A38 38 0 1 1 104 98.900ZM96 124L114 151L96 178L78 151Z" />
  </svg>
);

/** The owl beside the drawn name. Takes the text colour. */
export const Logo: React.FC<{ className?: string }> = ({ className }) => (
  <span className={cn('inline-flex h-[34px] items-center gap-3', className)} role="img" aria-label="IntelliPrep">
    <Mark className="h-full" />
    <svg viewBox="-0.5 -56 867 192" className="h-full w-auto" fill="none" stroke="currentColor" strokeWidth="13" aria-hidden="true">
      <path d="M6 -6V86M6 -56V-44M46 -6V86M46 40A40 40 0 0 1 126 40V86M170 -35V40A40 40 0 0 0 210 80M148 0H210M228 40H308A40 40 0 1 0 292 72M340 -56V40A40 40 0 0 0 380 80M398 -56V40A40 40 0 0 0 438 80M458 -6V86M458 -56V-44M498 -6V136M498 40A40 40 0 0 1 578 40A40 40 0 0 1 498 40M610 -6V86M610 40A40 40 0 0 1 650 0M668 40H748A40 40 0 1 0 732 72M780 -6V136M780 40A40 40 0 0 1 860 40A40 40 0 0 1 780 40" />
    </svg>
  </span>
);
