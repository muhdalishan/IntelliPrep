import React from 'react';
import { cn } from '../../components/UIComponents';
import { MasteryStatus, SubjectMastery, TopicMastery } from '../../services/masteryService';

// How well each topic is known, drawn the way every tube draws it: pale is learned, orange needs
// attention (a ring while it is only shaky), and hollow has not been tested.

export const LABEL: Record<MasteryStatus, string> = { strong: 'Strong', good: 'Good', shaky: 'Shaky', weak: 'Weak', untested: 'Not tested' };
const ORDER: MasteryStatus[] = ['strong', 'good', 'shaky', 'weak', 'untested'];
const FILL: Record<MasteryStatus, string> = {
  strong: 'bg-done text-on',
  good: 'bg-mid text-on',
  shaky: 'text-here shadow-[inset_0_0_0_3px_rgb(var(--here))]',
  weak: 'bg-here text-on',
  untested: 'text-soft shadow-[inset_0_0_0_3px_rgb(var(--hollow))]',
};

/** One topic's status on a panel. The dark ring keeps the pale one visible on white. */
export const Dot: React.FC<{ status: MasteryStatus }> = ({ status }) => (
  <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-tube"><span className={cn('h-4 w-4 rounded-full', FILL[status])} /></span>
);

/** How many topics are at each status, as one tube split in proportion, with its key. */
export const StatusTube: React.FC<{ counts: SubjectMastery['counts'] }> = ({ counts }) => {
  const present = ORDER.filter(status => counts[status] > 0);
  if (!present.length) return null;
  return (
    <div>
      <div aria-hidden="true" className="flex h-[60px] gap-1.5 rounded-full bg-tube p-2 lg:h-[76px] lg:gap-2 lg:p-2.5">
        {present.map(status => (
          <span key={status} style={{ flexGrow: counts[status] }} className={cn('grid min-w-11 basis-0 place-items-center rounded-full text-[20px] font-medium tabular-nums lg:min-w-14 lg:text-[22px]', FILL[status])}>{counts[status]}</span>
        ))}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-2">
        {ORDER.map(status => (
          <div key={status} className="flex items-center gap-2.5"><Dot status={status} /><dt>{LABEL[status]}</dt><dd className="font-medium tabular-nums">{counts[status]}</dd></div>
        ))}
      </dl>
    </div>
  );
};

/** A chapter's topics as circles in a small tube, in the order they are taught. */
export const TopicTube: React.FC<{ topics: TopicMastery[] }> = ({ topics }) => (
  <span aria-hidden="true" className="flex w-fit max-w-full flex-wrap gap-1.5 rounded-[20px] bg-tube p-2">
    {topics.map(t => <span key={t.topic} title={`${t.topic}, ${LABEL[t.status].toLowerCase()}`} className={cn('h-6 w-6 rounded-full', FILL[t.status])} />)}
  </span>
);
