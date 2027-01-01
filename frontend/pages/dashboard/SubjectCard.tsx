import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Layers, ListChecks, Trash2 } from 'lucide-react';
import { RowMenu } from '../../components/RowMenu';
import { Button, Card, ProgressBar } from '../../components/UIComponents';
import { SubjectProgress } from '../../hooks/useSubjectProgress';
import { daysUntil } from '../../services/studyStore';
import { ReadinessSkeleton } from './Skeletons';
import { DashboardSubject } from './useSubjects';

const countdown = (days: number | null) =>
  days === null ? 'No exam date' : days < 0 ? 'Exam done' : days === 0 ? 'Exam today' : `Exam in ${days} day${days === 1 ? '' : 's'}`;

/** One subject: its exam and how ready the student is. The whole card opens it. */
export const SubjectCard: React.FC<{
  subject: DashboardSubject;
  progress?: SubjectProgress;
  /** The topics are still on their way. */
  waiting: boolean;
  onDelete: () => void;
}> = ({ subject, progress, waiting, onDelete }) => {
  const navigate = useNavigate();
  const open = (tab: string) => navigate(`/subject/${subject.id}?tab=${tab}`);
  const shared = Boolean(subject.sharedIn && !subject.owned);
  const hasNotes = Boolean(progress?.mastery?.has_notes);
  return (
    <Card role="article" aria-label={subject.name} className="relative flex min-h-[168px] flex-col transition-colors duration-150 hover:bg-field/70 lg:p-5">
      <div className="flex items-start gap-2">
        <h3 className="line-clamp-2 min-w-0 flex-1 text-[18px] [overflow-wrap:anywhere]">
          <Link to={`/subject/${subject.id}`} title={subject.name} className="after:absolute after:inset-0 after:rounded-panel focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-hereink">{subject.name}</Link>
        </h3>
        <RowMenu label={`More for ${subject.name}`} className="z-10 -mr-2 -mt-1.5 focus-within:z-20" items={[
          { label: 'Notes', icon: FileText, onSelect: () => open('upload') },
          { label: 'Flashcards', icon: Layers, onSelect: () => open('flashcards') },
          { label: 'Quiz', icon: ListChecks, onSelect: () => open('quiz') },
          ...(shared ? [] : [{ label: 'Delete subject', icon: Trash2, danger: true, onSelect: onDelete }]),
        ]} />
      </div>
      <p className="text-[15px] text-muted">{countdown(daysUntil(subject.examDate))}</p>
      {shared && <p className="truncate text-[15px] text-muted">Shared in {subject.sharedIn!.join(', ')}</p>}
      <div className="mt-auto pt-5">
        {waiting ? <div role="status" aria-label={`Loading ${subject.name}`}><ReadinessSkeleton /></div>
          : progress?.topics.length ? <>
            <p className="mb-2 text-[15px]">{progress.readiness}% ready</p>
            <ProgressBar value={progress.readiness} label={`${subject.name}, how ready you are`} />
          </> : <Button variant="secondary" size="sm" className="relative z-10" onClick={() => open(hasNotes ? 'mindmap' : 'upload')}>{hasNotes ? 'Map topics' : 'Add notes'}</Button>}
      </div>
    </Card>
  );
};
