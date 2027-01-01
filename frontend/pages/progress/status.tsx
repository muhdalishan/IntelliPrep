import React from 'react';
import { cn } from '../../components/UIComponents';
import { MasteryStatus, SubjectMastery, TopicMastery } from '../../services/masteryService';

// How well each topic is known, as small dots: ink is learned, orange needs work, hollow has not been
// tested. The five levels behind them are in words where a topic is listed by name.

export const LABEL: Record<MasteryStatus, string> = { strong: 'Strong', good: 'Good', shaky: 'Shaky', weak: 'Weak', untested: 'Not tested' };
const FILL: Record<MasteryStatus, string> = {
  strong: 'bg-ink',
  good: 'bg-ink',
  shaky: 'bg-here',
  weak: 'bg-here',
  untested: 'shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]',
};

const GROUPS: { label: string; of: MasteryStatus[] }[] = [
  { label: 'Learned', of: ['strong', 'good'] },
  { label: 'Needs work', of: ['weak', 'shaky'] },
  { label: 'Not tested', of: ['untested'] },
];

/** One topic's status. */
export const Dot: React.FC<{ status: MasteryStatus }> = ({ status }) => (
  <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', FILL[status])} />
);

/** How many topics are learned, need work or are untested. */
export const StatusKey: React.FC<{ counts: SubjectMastery['counts'] }> = ({ counts }) => (
  <dl className="grid w-full grid-cols-3 text-center">
    {GROUPS.map(({ label, of }) => (
      <div key={label} className="flex flex-col-reverse">
        <dt className="flex items-center justify-center gap-1.5 whitespace-nowrap text-[14px] text-muted"><Dot status={of[0]} />{label}</dt>
        <dd className="text-[20px] font-medium tabular-nums">{of.reduce((sum, status) => sum + counts[status], 0)}</dd>
      </div>
    ))}
  </dl>
);

// A ring is too fine to read on a thin bar.
const barOf = (status: MasteryStatus) => (status === 'untested' ? 'bg-hollow/25' : FILL[status]);

/** A chapter's topics as one thin bar with a piece for each, in the order they are taught. */
export const TopicBar: React.FC<{ topics: TopicMastery[] }> = ({ topics }) => (
  <span aria-hidden="true" className="flex h-1.5 gap-1">
    {topics.map(t => <span key={t.topic} className={cn('min-w-1 flex-1 rounded-full', barOf(t.status))} />)}
  </span>
);
