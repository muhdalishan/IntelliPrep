import React from 'react';
import type { Feature, FeatureUse } from '../../services/adminService';
import { count, money } from './money';

const NAMES: Record<Feature, string> = {
  chat: 'Chat', live: 'Live voice', quizzes: 'Quizzes', flashcards: 'Flashcards', summaries: 'Summaries',
  exams: 'Exams', notes: 'Notes', documents: 'Documents', voice: 'Dictation', other: 'Everything else',
};

/** Time in live voice, in whole minutes. */
export const minutes = (seconds: number) => (seconds > 0 && seconds < 60 ? 'under 1 min' : `${count(Math.round(seconds / 60))} min`);

/** What the last 30 days were spent on, biggest first. */
export const Features: React.FC<{ features: FeatureUse[] }> = ({ features }) => {
  const used = features.filter(f => f.cost_usd > 0 || f.requests > 0 || f.seconds > 0);
  const most = Math.max(...used.map(f => f.cost_usd));
  if (!used.length) return <p className="text-muted">Nothing spent in the last 30 days</p>;
  return (
    <ul className="grid gap-3">
      {used.map(f => (
        <li key={f.feature}>
          <span className="flex items-baseline justify-between gap-4">
            <span>{NAMES[f.feature]}{f.feature === 'live' && f.seconds > 0 && <span className="ml-2 text-[15px] text-muted">{minutes(f.seconds)}</span>}</span>
            <span className="tabular-nums">{money(f.cost_usd)}</span>
          </span>
          <span className="mt-1.5 block h-0.5 rounded-full bg-mid" style={{ width: most ? `max(${f.cost_usd / most * 100}%, 2px)` : 0 }} />
        </li>
      ))}
    </ul>
  );
};
