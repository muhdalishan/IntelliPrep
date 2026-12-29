import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { Tube, TubeTopic } from '../../components/Tube';
import { Button, IconButton } from '../../components/UIComponents';
import { SubjectProgress } from '../../hooks/useSubjectProgress';
import { daysUntil } from '../../services/studyStore';
import { DashboardSubject } from './useSubjects';

// Past this many circles the tube folds so often on a phone that it stops being readable.
const MOST_TOPICS = 24;

/** The subject's circles: its topics, or its chapters when there are too many topics. */
const circles = (progress?: SubjectProgress): TubeTopic[] => {
  const topics = progress?.topics ?? [];
  const chapters = progress?.mastery?.chapters ?? [];
  if (topics.length <= MOST_TOPICS || chapters.length < 3) return topics;
  const stateOf = new Map(topics.map(t => [t.name, t.state]));
  return chapters.map(chapter => {
    const states = chapter.topics.map(t => stateOf.get(t.topic));
    return { name: chapter.name, state: states.includes('next') ? 'next' : states.every(s => s === 'done') ? 'done' : 'ahead' };
  });
};

const ExamCountdown: React.FC<{ days: number | null }> = ({ days }) => {
  if (days === null) return <span className="text-muted">No exam date</span>;
  if (days < 0) return <span className="text-muted">Exam done</span>;
  if (days === 0) return <span className="font-medium">Exam today</span>;
  return <span><span className="font-medium">{days} day{days === 1 ? '' : 's'}</span> <span className="text-muted">left</span></span>;
};

const TABS = [['upload', 'Notes'], ['flashcards', 'Flashcards'], ['quiz', 'Quiz']] as const;

/** What stands in the tube's place until the subject has topics. */
const NoTopics: React.FC<{ hasNotes: boolean; examDate: string | null; onNotes: () => void; onMap: () => void }> = ({ hasNotes, examDate, onNotes, onMap }) => (
  <div className="flex min-h-[60px] items-center justify-between gap-3 rounded-full bg-tube py-1.5 pl-6 pr-1.5 text-white">
    <span className="flex flex-col leading-[1.25] sm:flex-row sm:gap-4">
      {hasNotes ? 'Topics not mapped yet' : 'No notes yet'}
      {examDate && <span className="text-soft">Exam {new Date(`${examDate.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
    </span>
    <Button variant="onTube" onClick={hasNotes ? onMap : onNotes}>{hasNotes ? 'Map topics' : 'Add notes'}</Button>
  </div>
);

export const SubjectRow: React.FC<{
  subject: DashboardSubject;
  progress?: SubjectProgress;
  /** The topics are still on their way. */
  waiting: boolean;
  lastQuiz?: { score: number; total: number };
  onDelete: () => void;
}> = ({ subject, progress, waiting, lastQuiz, onDelete }) => {
  const navigate = useNavigate();
  const open = (tab: string, focus?: string) => navigate(`/subject/${subject.id}?tab=${tab}${focus ? `&focus=${encodeURIComponent(focus)}` : ''}`);
  const shared = Boolean(subject.sharedIn && !subject.owned);
  const days = daysUntil(subject.examDate);
  const examDate = days !== null && days >= 0 ? subject.examDate! : null;
  const topics = circles(progress);
  const who = shared ? `Shared in ${subject.sharedIn!.join(', ')}` : subject.teacher;
  return (
    <article className="group relative border-t border-line py-6 first:border-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[22px] [overflow-wrap:anywhere]">
            <Link to={`/subject/${subject.id}`} className="after:absolute after:inset-0">{subject.name}</Link>
          </h2>
          <p className="flex flex-wrap gap-x-4 text-[16px] text-muted">
            {who && <span>{who}</span>}
            {progress && progress.topics.length > 0 && <span>{progress.readiness}% ready</span>}
            {progress && progress.topics.length > 0 && <span>{progress.topics.filter(t => t.state === 'done').length} of {progress.topics.length} topics learned</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          {lastQuiz && <span className="tabular-nums"><span className="font-medium">{lastQuiz.score}/{lastQuiz.total}</span> <span className="text-muted">last quiz</span></span>}
          <ExamCountdown days={days} />
          <div className="relative -mx-4 flex items-center lg:mx-0">
            {TABS.map(([tab, label]) => <Button key={tab} variant="ghost" size="sm" className="font-normal text-ink" onClick={() => open(tab)}>{label}</Button>)}
            {!shared && <IconButton label={`Delete ${subject.name}`} icon={Trash2} size="sm" onClick={onDelete} />}
          </div>
        </div>
      </div>
      {waiting ? <div className="h-[60px] rounded-full bg-field" role="status" aria-label={`Loading ${subject.name}`} />
        : <div className="relative">
          {topics.length
            ? <Tube label={`${subject.name} topics`} topics={topics} examDate={examDate} onPick={topic => open('quiz', topic.name)} />
            : <NoTopics hasNotes={Boolean(progress?.mastery?.has_notes)} examDate={examDate} onNotes={() => open('upload')} onMap={() => open('mindmap')} />}
        </div>}
    </article>
  );
};
