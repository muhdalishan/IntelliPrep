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
  { key: 'todo', label: 'To study', look: 'shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]' },
  { key: 'learning', label: 'Learning', look: 'bg-here' },
  { key: 'practiced', label: 'Practised', look: 'bg-mid' },
  { key: 'mastered', label: 'Mastered', look: 'bg-ink' },
] as const;

/** Planner tasks by stage, as one thin bar split in proportion, with its key. */
export const PlannerStages: React.FC<{ tasks: DashboardData['tasks'] }> = ({ tasks }) => (
  <Section title="Planner">
    {STAGES.every(({ key }) => !tasks[key]) ? <Empty>No tasks in your planner yet</Empty> : <>
      <div className="mt-3 flex h-2 gap-1" aria-hidden="true">
        {STAGES.filter(({ key }) => tasks[key] > 0).map(({ key, look }) => (
          <span key={key} className={cn('min-w-2 basis-0 rounded-full', look)} style={{ flexGrow: tasks[key] }} />
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-7 gap-y-1.5 text-[15px]">
        {STAGES.map(({ key, label, look }) => (
          <div key={key} className="flex items-center gap-2.5">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', look)} aria-hidden="true" />
            <dt className="text-muted">{label}</dt>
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
            <li key={`${subject_name}-${topic_name}`} className="py-2.5">
              <p className="flex justify-between gap-4"><span className="truncate" title={topic_name}>{topic_name}</span><span className="tabular-nums">{percent}%</span></p>
              <ProgressBar value={percent} label={`${topic_name}, how likely`} className="my-2" />
              <p className="truncate text-[15px] text-muted">{subject_name}</p>
            </li>
          );
        })}
      </ul>
    )}
  </Section>
);

const line = 'flex min-h-11 items-center gap-4 py-2';

export const RecentScores: React.FC<{ scores: DashboardData['recent_quiz_scores'] }> = ({ scores }) => (
  <Section title="Recent scores">
    {!scores.length ? <Empty>Your quiz scores will be here</Empty> : (
      <ul>
        {scores.slice(0, 4).map(quiz => (
          <li key={`${quiz.quiz_title}-${quiz.submitted_at}`} className={line}>
            <span className="min-w-0 flex-1">
              <span className="block truncate" title={quiz.quiz_title}>{quiz.quiz_title}</span>
              <span className="block truncate text-[15px] text-muted">{quiz.subject_name}</span>
            </span>
            <span className="tabular-nums">{quiz.score}/{quiz.total}</span>
          </li>
        ))}
      </ul>
    )}
  </Section>
);

const DocumentStatus: React.FC<{ status: string }> = ({ status }) =>
  status === 'failed' ? <span className="text-[15px] text-danger">Couldn't be read</span>
    : <span className="text-[15px] text-muted">{status === 'completed' ? 'Ready' : 'Reading'}</span>;

export const RecentNotes: React.FC<{ documents: DashboardData['recent_documents'] }> = ({ documents }) => (
  <Section title="Recent notes">
    {!documents.length ? <Empty>No notes uploaded yet</Empty> : (
      <ul>
        {documents.slice(0, 4).map(({ id, filename, status }) => (
          <li key={id} className={line}>
            <FileText className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate" title={filename}>{filename}</span>
            <DocumentStatus status={status} />
          </li>
        ))}
      </ul>
    )}
  </Section>
);
