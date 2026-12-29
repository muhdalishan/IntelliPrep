import React from 'react';
import { Owl } from '../Owl';

const GOOD = 0.7;

/** The top of a finished quiz or exam: how it went, and what to do next. */
export const ResultHead: React.FC<{ score: number; total: number; next: string; children?: React.ReactNode; actions: React.ReactNode }> = ({ score, total, next, children, actions }) => {
  const share = total ? score / total : 0;
  return (
    <div className="flex flex-col items-center gap-x-12 gap-y-5 text-center sm:flex-row sm:text-left">
      <Owl pose={share >= GOOD ? 'celebrating' : 'reading'} className="h-36 lg:h-44" />
      <div className="min-w-0 flex-1" role="status">
        <p className="text-[56px] font-medium leading-none tracking-[-.02em] lg:text-[72px]">{score} / {total}</p>
        <p className="mt-3 text-[21px] font-medium leading-snug">{next}</p>
        {children && <div className="mt-2 grid gap-1 text-muted">{children}</div>}
        <div className="mt-6 flex flex-wrap justify-center gap-2 sm:justify-start">{actions}</div>
      </div>
    </div>
  );
};

/** Opens Nova with a question already asked. */
export const askNova = (message: string) => window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message } }));
