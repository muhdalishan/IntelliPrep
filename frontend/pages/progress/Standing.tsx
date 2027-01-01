import React, { useEffect, useState } from 'react';
import { Card, cn } from '../../components/UIComponents';
import { StudentProfile, SubjectMastery } from '../../services/masteryService';
import { StatusKey } from './status';

const whenOf = (days: number | null) => (days === null || days < 0 ? null : days === 0 ? 'Exam today' : days === 1 ? 'Exam tomorrow' : `Exam in ${days} days`);

const RADIUS = 88;

/** Readiness as a ring that fills when the page opens. */
const Ring: React.FC<{ percent: number }> = ({ percent }) => {
  const [filled, setFilled] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setFilled(percent));
    return () => cancelAnimationFrame(frame);
  }, [percent]);
  return (
    <div className="relative h-[200px] w-[200px]">
      <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" fill="none" strokeWidth="10" strokeLinecap="round" aria-hidden="true">
        <circle cx="100" cy="100" r={RADIUS} className="stroke-hollow/25" />
        {percent > 0 && <circle cx="100" cy="100" r={RADIUS} pathLength={100} strokeDasharray="100 100" strokeDashoffset={100 - filled}
          className="stroke-ink transition-[stroke-dashoffset] duration-700 ease-settle motion-reduce:transition-none" />}
      </svg>
      <p className="absolute inset-0 grid place-content-center text-center">
        <span className="text-[48px] font-medium leading-none tracking-[-.03em] tabular-nums">{percent}%</span>
        <span className="mt-1.5 text-muted">ready</span>
      </p>
    </div>
  );
};

/** How ready the student is for this subject, in one look. */
export const Standing: React.FC<{ subject: SubjectMastery; daysLeft: number | null }> = ({ subject, daysLeft }) => (
  <Card className="flex flex-col items-center justify-center gap-6">
    <h2 className="sr-only">{subject.name}</h2>
    <Ring percent={Math.round(subject.readiness * 100)} />
    {whenOf(daysLeft) && <p className="font-medium">{whenOf(daysLeft)}</p>}
    <StatusKey counts={subject.counts} />
  </Card>
);

const percent = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)}%`);

const changeOf = (now: number | null, before: number | null) => {
  if (now === null || before === null) return null;
  const points = Math.round(now * 100) - Math.round(before * 100);
  return points === 0 ? 'same as last week' : `${points > 0 ? 'up' : 'down'} ${Math.abs(points)} from last week`;
};

/** The answers so far, as three numbers on one line. */
export const Numbers: React.FC<{ profile: StudentProfile }> = ({ profile: { answered, accuracy, accuracy_this_week: now, accuracy_last_week: before } }) => {
  const items = [
    { value: String(answered), label: answered === 1 ? 'question answered' : 'questions answered' },
    { value: percent(answered ? accuracy : null), label: 'right so far' },
    { value: percent(now), label: ['right this week', changeOf(now, before)].filter(Boolean).join(', ') },
  ];
  return (
    <Card>
      <dl className="grid gap-5 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
        {items.map(({ value, label }, i) => (
          <div key={label} className={cn('flex flex-col-reverse max-sm:flex-row-reverse max-sm:items-baseline max-sm:justify-between', i > 0 && 'sm:pl-7')}>
            <dt className="text-[15px] text-muted">{label.charAt(0).toUpperCase() + label.slice(1)}</dt>
            <dd className="text-[28px] font-medium leading-tight tracking-[-.02em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
};
