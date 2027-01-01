import React from 'react';
import { TopicsSkeleton } from '../../components/Skeleton';
import { CalendarDays, ClipboardCheck, Layers, ListChecks, LucideIcon, Target } from 'lucide-react';
import { RowMenu } from '../../components/RowMenu';
import { ToolTile } from '../../components/study/ToolTile';
import { Button, Card, Spinner, Working } from '../../components/UIComponents';
import { useFreshTopics } from '../../hooks/useFreshTopics';
import { studyNext, SubjectProgress, useSubjectProgress } from '../../hooks/useSubjectProgress';
import { TabType } from '../../types';
import { AddNotes } from './AddNotes';
import { SourceSelection, SourcesPane } from './SourcesPane';
import { StartHere, StartStep } from './StartHere';
import { Timetable } from './Timetable';
import { standing, TopicActions, Topics } from './Topics';
import { Material } from './useMaterial';
import { Numbers } from './useNumbers';
import { useSubject, WorkspaceSubject } from './useSubject';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The one topic to study now, and the two ways to do it. */
const StudyNext: React.FC<{ progress: SubjectProgress; onExam: () => void } & TopicActions> = ({ progress, onExam, onSummary, onPractise }) => {
  const topic = progress.mastery?.chapters.flatMap(c => c.topics).find(t => t.topic === progress.next);
  return (
    <section aria-label="Study next" className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-[15px] text-muted">{topic ? 'Study next' : 'Well done'}</p>
        <h2 className="text-[24px] [overflow-wrap:anywhere]">{topic?.topic ?? 'You have learned every topic'}</h2>
        <div className="flex flex-wrap items-center gap-x-2 text-[15px] text-muted">
          <p>{topic ? standing(topic) : 'Keep it fresh with a timed exam'}</p>
          {topic && progress.choices.length > 1 && <RowMenu label="Study another topic" text="Change topic" orange align="left" items={progress.choices.map(name => ({ label: name, checked: name === progress.next, onSelect: () => studyNext(progress.id, name) }))} />}
        </div>
      </div>
      <div className="flex flex-row-reverse gap-1 max-sm:w-full sm:flex-row">
        {topic ? <>
          <Button variant="ghost" onClick={() => onSummary(topic.topic)}>Read summary</Button>
          <Button className="max-sm:flex-1" onClick={() => onPractise(topic.topic)}>Practise</Button>
        </> : <Button className="max-sm:flex-1" onClick={onExam}>Timed exam</Button>}
      </div>
    </section>
  );
};

const flashcardStatus = (numbers: Numbers | null) => {
  if (!numbers) return '';
  const { toReview, total } = numbers.cards;
  return toReview ? `${toReview} to review` : total ? 'All caught up' : 'None yet';
};

export const Overview: React.FC<{
  subject: WorkspaceSubject;
  workspace: ReturnType<typeof useSubject>;
  numbers: Numbers | null;
  weak: number;
  material: Material;
  topics: ReturnType<typeof useFreshTopics>;
  onOpen: (tab: TabType) => void;
  onOpenNote: (note: SourceSelection) => void;
} & TopicActions> = ({ subject, workspace, numbers, weak, material, topics, onOpen, onOpenNote, onSummary, onPractise }) => {
  const { onAccount } = workspace;
  const { ready, byId } = useSubjectProgress();
  const progress = onAccount ? byId[subject.id] : undefined;
  const hasTopics = Boolean(progress?.topics.length);
  const hasNotes = material.choices.length > 0 || Boolean(numbers?.documents) || Boolean(progress?.mastery?.has_notes);
  const waiting = onAccount && !ready;

  const start: StartStep[] = [
    { title: 'Add your lecture notes', note: 'PDF, slides, audio or text. Everything here is made from them', action: 'Add notes', done: hasNotes, onGo: () => onOpen('upload') },
    onAccount
      ? { title: 'Split them into topics', note: 'So you can study one at a time and see what is left', action: 'Find topics', done: false, onGo: () => onOpen('mindmap') }
      : { title: 'Read a summary', note: 'The key points from your notes', action: 'Summarise', done: false, onGo: () => onOpen('summary') },
    { title: 'Test yourself', note: 'A short quiz shows what you already know', action: 'Take a quiz', done: Boolean(numbers?.lastQuiz), onGo: () => onOpen('quiz') },
  ];
  const tools: { label: string; note: string; tab: TabType; icon: LucideIcon }[] = [
    { label: 'Flashcards', note: flashcardStatus(numbers), tab: 'flashcards', icon: Layers },
    { label: 'Weak topics', note: weak ? `${weak} to go over` : 'None', tab: 'weak-topics', icon: Target },
    { label: 'Quiz', note: '5 questions', tab: 'quiz', icon: ListChecks },
    { label: 'Mock exam', note: 'Against the clock', tab: 'exam', icon: ClipboardCheck },
  ];
  const schedule = subject.schedule ?? [];
  const left = progress?.mastery?.outline_stale ? progress.mastery.sources.filter(s => !s.in_map).length : 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {waiting ? <TopicsSkeleton />
        : hasTopics ? (
          <Card className="grid grid-cols-[minmax(0,1fr)] gap-8">
            <StudyNext progress={progress!} onExam={() => onOpen('exam')} onSummary={onSummary} onPractise={onPractise} />
            <Topics progress={progress!} onSummary={onSummary} onPractise={onPractise} />
            {topics.updating ? <p role="status" className="flex items-center gap-2.5 text-[15px] text-muted"><Spinner />Adding topics from your other notes</p>
              : left > 0 && <div className="flex flex-wrap items-center justify-between gap-x-4"><p className="text-[15px] text-muted">{plural(left, 'note')} not in these topics yet</p><Button variant="ghost" size="sm" className="-mr-3.5" onClick={() => { void topics.update(); }}>Add to topics</Button></div>}
          </Card>
        ) : topics.updating ? <Card><Working title="Reading your notes" note="Splitting them into topics takes about half a minute" /></Card>
          : <StartHere steps={start} />}

      {/* Until there are notes, everything else would only be made from nothing. */}
      {hasNotes && (
        <ul aria-label="Tools" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tools.map(({ tab, ...tool }) => <li key={tab}><ToolTile {...tool} onOpen={() => onOpen(tab)} /></li>)}
        </ul>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        {hasNotes && <SourcesPane material={material} activePreviewName={null} choosing={false} onDoneChoosing={() => {}} onPreview={onOpenNote} action={<AddNotes material={material} size="sm" />} />}
        <Card role="region" aria-labelledby="dates-title">
          <h2 id="dates-title" className="mb-2 flex min-h-[var(--control-sm)] items-center gap-3"><CalendarDays className="h-5 w-5 text-muted" strokeWidth={1.75} aria-hidden="true" />Exam and classes</h2>
          <Timetable examDate={subject.examDate} schedule={schedule} about={[subject.teacher, subject.credits && plural(subject.credits, 'credit')].filter(Boolean).join(', ')}
            onExamDate={workspace.setExamDate} onSchedule={workspace.setSchedule} />
        </Card>
      </div>
    </div>
  );
};
