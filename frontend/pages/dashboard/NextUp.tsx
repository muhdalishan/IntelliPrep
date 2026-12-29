import React from 'react';
import { Button } from '../../components/UIComponents';

/** The topic to do now, across all subjects. */
export const NextUp: React.FC<{ topic: string; subject: string; onPractise: () => void }> = ({ topic, subject, onPractise }) => (
  <section aria-label="Up next" className="mb-5 flex flex-col gap-4 rounded-[52px] bg-tube p-3 text-white sm:flex-row sm:items-center sm:rounded-[60px] sm:p-[18px]">
    <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-[22px]">
      <span className="h-16 w-16 shrink-0 rounded-full bg-here sm:h-20 sm:w-20" aria-hidden="true" />
      <div className="min-w-0 pr-4">
        <h2 className="line-clamp-2 text-[25px] [overflow-wrap:anywhere] lg:text-[36px] lg:leading-[1.1]">{topic}</h2>
        <p className="mt-0.5 truncate text-soft">Up next in {subject}</p>
      </div>
    </div>
    <Button variant="onTube" className="h-16 px-9 text-[20px] sm:h-20" onClick={onPractise}>Practise</Button>
  </section>
);
