import React from 'react';
import { FileText } from 'lucide-react';
import { DashboardData } from '../services/dashboardService';
import { cn, ProgressBar } from './UIComponents';

// What the server knows about the days ahead: the shared planner, likely exam topics, recent
// scores and notes being read. Each part sits straight on the page's ground.

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="min-w-0"><h2 className="mb-2">{title}</h2>{children}</section>
);

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="py-2 text-muted">{children}</p>;

const STAGES = [
  { key: 'todo', label: 'To study', look: 'border-[3px] border-hollow text-white' },
  { key: 'learning', label: 'Learning', look: 'bg-here text-on' },
  { key: 'practiced', label: 'Practised', look: 'bg-mid text-on' },
  { key: 'mastered', label: 'Mastered', look: 'bg-done text-on' },
] as const;

/** Planner tasks by stage, as pills in one tube. */
export const PlannerStages: React.FC<{ tasks: DashboardData['tasks'] }> = ({ tasks }) => (
  <Section title="Planner">
    {STAGES.every(({ key }) => !tasks[key]) ? <Empty>No tasks in your planner yet</Empty> : <>
      <div className="mt-4 flex h-[68px] gap-2 rounded-full bg-tube p-2" aria-hidden="true">
        {STAGES.filter(({ key }) => tasks[key] > 0).map(({ key, look }) => (
          <span key={key} className={cn('grid min-w-[52px] basis-0 place-items-center rounded-full text-[21px] font-medium', look)} style={{ flexGrow: tasks[key] }}>{tasks[key]}</span>
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-7 gap-y-2.5">
        {STAGES.map(({ key, label, look }) => (
          <div key={key} className="flex items-center gap-2.5">
            <span className="rounded-full bg-tube p-[3px]" aria-hidden="true"><span className={cn('block h-3.5 w-3.5 rounded-full', look, key === 'todo' && 'border-2')} /></span>
            <dt>{label}</dt>
            <dd className="ml-auto font-medium tabular-nums">{tasks[key]}</dd>
          </div>
        ))}
      </dl>
    </>}
  </Section>
);

export const LikelyTopics: React.FC<{ predictions: DashboardData['top_predictions'] }> = ({ predictions }) => (
  <Section title="Likely exam topics">
    {!predictions.length ? <Empty>Upload 3 or more past papers to see predictions</Empty> : (
      <ul>
        {predictions.slice(0, 4).map(({ topic_name, subject_name, confidence }) => {
          const percent = Math.round(confidence * 100);
          return (
            <li key={`${subject_name}-${topic_name}`} className="py-3">
              <p className="flex justify-between gap-4 font-medium"><span className="truncate" title={topic_name}>{topic_name}</span><span className="tabular-nums">{percent}%</span></p>
              <ProgressBar value={percent} label={`${topic_name}, how likely`} className="my-2" />
              <p className="truncate text-[16px] text-muted">{subject_name}</p>
            </li>
          );
        })}
      </ul>
    )}
  </Section>
);

const line = 'flex min-h-[56px] items-center gap-4 border-t border-line py-3 first:border-0';

export const RecentScores: React.FC<{ scores: DashboardData['recent_quiz_scores'] }> = ({ scores }) => (
  <Section title="Recent scores">
    {!scores.length ? <Empty>Your quiz scores will be here</Empty> : (
      <ul>
        {scores.slice(0, 4).map(quiz => (
          <li key={`${quiz.quiz_title}-${quiz.submitted_at}`} className={line}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium" title={quiz.quiz_title}>{quiz.quiz_title}</span>
              <span className="block truncate text-[16px] text-muted">{quiz.subject_name}</span>
            </span>
            <span className="text-[22px] font-medium tabular-nums">{quiz.score}/{quiz.total}</span>
          </li>
        ))}
      </ul>
    )}
  </Section>
);

const DocumentStatus: React.FC<{ status: string }> = ({ status }) =>
  status === 'failed' ? <span className="text-[16px] text-danger">Couldn't be read</span>
    : <span className="text-[16px] text-muted">{status === 'completed' ? 'Ready' : 'Reading'}</span>;

export const RecentNotes: React.FC<{ documents: DashboardData['recent_documents'] }> = ({ documents }) => (
  <Section title="Recent notes">
    {!documents.length ? <Empty>No notes uploaded yet</Empty> : (
      <ul>
        {documents.slice(0, 4).map(({ id, filename, status }) => (
          <li key={id} className={line}>
            <FileText className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate" title={filename}>{filename}</span>
            <DocumentStatus status={status} />
          </li>
        ))}
      </ul>
    )}
  </Section>
);
