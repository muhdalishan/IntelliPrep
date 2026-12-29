import React from 'react';
import { Card, cn } from '../../components/UIComponents';
import { SubjectMastery, TopicMastery } from '../../services/masteryService';
import { StatusTube } from './status';

const whenOf = (days: number | null) => (days === null || days < 0 ? null : days === 0 ? 'Paper today' : days === 1 ? 'Paper tomorrow' : `Paper in ${days} days`);

/** How ready the student is for this subject, in one look. */
export const Standing: React.FC<{ subject: SubjectMastery; daysLeft: number | null }> = ({ subject, daysLeft }) => (
  <Card className="grid grid-cols-[minmax(0,1fr)] gap-7 lg:gap-9 lg:py-8">
    <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-5">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="text-[28px] leading-[1.1] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[36px]">{subject.name}</h2>
        {whenOf(daysLeft) && <p className="mt-1 font-medium">{whenOf(daysLeft)}</p>}
        <p className="mt-3 max-w-[38em] text-muted">{subject.profile.summary}</p>
      </div>
      <p className="flex items-baseline gap-2.5">
        <span className="text-[72px] font-medium leading-[.85] tracking-[-.03em] tabular-nums lg:text-[104px]">{Math.round(subject.readiness * 100)}<span className="text-[.5em]">%</span></span>
        <span className="text-[20px] text-muted">ready</span>
      </p>
    </div>
    <StatusTube counts={subject.counts} />
  </Card>
);

const PILL = 'inline-flex min-h-11 max-w-full items-center rounded-[22px] px-4 py-2 text-left font-medium text-on [overflow-wrap:anywhere]';

const TopicPills: React.FC<{ title: string; topics: TopicMastery[]; none: string; note?: string; onPick?: (topic: string) => void }> = ({ title, topics, none, note, onPick }) => (
  <section>
    <h2 className="mb-4">{title}</h2>
    {topics.length ? (
      <ul className="flex w-fit max-w-full flex-wrap gap-2 rounded-[32px] bg-tube p-2.5">
        {topics.map(({ topic }) => (
          <li key={topic} className="max-w-full">
            {onPick
              ? <button type="button" title={`Practise ${topic}`} onClick={() => onPick(topic)} className={cn(PILL, 'bg-here transition-opacity hover:opacity-85 focus-visible:outline-white')}>{topic}</button>
              : <span className={cn(PILL, 'bg-done')}>{topic}</span>}
          </li>
        ))}
      </ul>
    ) : <p className="text-muted">{none}</p>}
    {note && <p className="mt-3 text-muted">{note}</p>}
  </section>
);

/** The weakest and strongest topics side by side. Picking a weak one starts a quiz on it. */
export const WeakAndStrong: React.FC<{ subject: SubjectMastery; onPractise: (topic: string) => void }> = ({ subject, onPractise }) => {
  const topics = subject.chapters.flatMap(c => c.topics);
  const { fixed } = subject.profile;
  return (
    <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
      <TopicPills title="Lowest scores" topics={topics.filter(t => t.status === 'weak').slice(0, 6)} none="Nothing under 40% right now" note={fixed.length ? `Turned around: ${fixed.join(', ')}` : undefined} onPick={onPractise} />
      <TopicPills title="You're good at" topics={topics.filter(t => t.status === 'strong').slice(0, 6)} none="Three right answers in a row put a topic here" />
    </div>
  );
};
