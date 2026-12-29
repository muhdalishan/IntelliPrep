import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button, Card } from '../../components/UIComponents';
import { SubjectProgress, useSubjectProgress } from '../../hooks/useSubjectProgress';
import { daysUntil } from '../../services/studyStore';
import { TabType } from '../../types';
import { StartHere, StartStep } from './StartHere';
import { Timetable } from './Timetable';
import { standing, TopicActions, Topics } from './Topics';
import { Numbers } from './useNumbers';
import { useSubject, WorkspaceSubject } from './useSubject';

interface Step { title: string; note: string; action: string; tab: TabType }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const stepsFor = (numbers: Numbers | null, onAccount: boolean, weak: number, daysLeft: number | null): Step[] => {
  const steps: Step[] = [];
  const toReview = numbers?.cards.toReview ?? 0;
  if (toReview) steps.push({
    title: onAccount ? `${plural(toReview, 'flashcard')} due today` : `Review ${plural(toReview, 'flashcard')}`,
    note: onAccount ? 'Review them before they slip' : 'Mark the ones you know as mastered', action: 'Review', tab: 'flashcards',
  });
  if (weak) steps.push({ title: `${plural(weak, 'weak topic')} to go over`, note: 'From questions you got wrong or flagged', action: 'Go over', tab: 'weak-topics' });
  if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 14) steps.push({ title: 'Do a timed exam', note: 'Practise under exam conditions', action: 'Start', tab: 'exam' });
  if (numbers && !numbers.lastQuiz) steps.push({ title: 'Take a practice quiz', note: 'Find out what you already know', action: 'Start', tab: 'quiz' });
  if (numbers && !numbers.cards.total) steps.push({ title: 'Make flashcards', note: 'A few minutes a day, up to the exam', action: 'Make', tab: 'flashcards' });
  return steps;
};

/** The one topic to study now, why, and the two ways to do it. */
const StudyNext: React.FC<{ progress: SubjectProgress; onExam: () => void } & TopicActions> = ({ progress, onExam, onSummary, onPractise }) => {
  const chapter = progress.mastery?.chapters.find(c => c.topics.some(t => t.topic === progress.next));
  const topic = chapter?.topics.find(t => t.topic === progress.next);
  return (
    <Card role="region" aria-label="Study next" className="flex flex-wrap items-center justify-between gap-x-10 gap-y-6 lg:py-8">
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-muted">{topic ? 'Study next' : 'Well done'}</p>
        <h2 className="mt-0.5 text-[30px] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[40px] lg:leading-[1.1]">{topic?.topic ?? 'You have learned every topic'}</h2>
        <p className="mt-1.5 text-muted">{topic ? `${chapter!.name === topic.topic ? '' : `${chapter!.name}, `}${standing(topic)}` : 'Keep it fresh with a timed exam'}</p>
      </div>
      <div className="flex gap-2 max-sm:w-full">
        {topic ? <>
          <Button variant="secondary" size="lg" className="max-sm:flex-1 max-sm:px-4" onClick={() => onSummary(topic.topic)}>Read summary</Button>
          <Button size="lg" className="max-sm:flex-1 max-sm:px-4" onClick={() => onPractise(topic.topic)}>Practise</Button>
        </> : <Button size="lg" className="max-sm:flex-1" onClick={onExam}>Timed exam</Button>}
      </div>
    </Card>
  );
};

const ToDo: React.FC<{ steps: Step[]; onOpen: (tab: TabType) => void }> = ({ steps, onOpen }) => (
  <section aria-labelledby="todo-title">
    <h2 id="todo-title" className="mb-2">Also to do</h2>
    <ul>
      {steps.map(step => (
        <li key={step.title} className="border-t border-line first:border-0">
          <button type="button" onClick={() => onOpen(step.tab)} className="group flex w-full items-center gap-5 rounded-item py-4 text-left">
            <span className="min-w-0 flex-1"><span className="block font-medium">{step.title}</span><span className="block text-[16px] text-muted">{step.note}</span></span>
            <span className="flex shrink-0 items-center gap-2 font-medium">{step.action}<ArrowRight className="h-5 w-5 transition-transform duration-150 ease-settle group-hover:translate-x-[3px]" strokeWidth={1.75} /></span>
          </button>
        </li>
      ))}
    </ul>
  </section>
);

export const Overview: React.FC<{
  subject: WorkspaceSubject;
  workspace: ReturnType<typeof useSubject>;
  numbers: Numbers | null;
  weak: number;
  notes: number;
  onOpen: (tab: TabType) => void;
} & TopicActions> = ({ subject, workspace, numbers, weak, notes, onOpen, onSummary, onPractise }) => {
  const { onAccount } = workspace;
  const { ready, byId } = useSubjectProgress();
  const progress = onAccount ? byId[subject.id] : undefined;
  const hasTopics = Boolean(progress?.topics.length);
  const hasNotes = notes > 0 || Boolean(numbers?.documents) || Boolean(progress?.mastery?.has_notes);
  const waiting = onAccount && !ready;

  const start: StartStep[] = [
    { title: 'Add your lecture notes', note: hasNotes ? 'Added' : 'PDF, slides, audio or text. Everything here is made from them', action: 'Add notes', done: hasNotes, onGo: () => onOpen('upload') },
    onAccount
      ? { title: 'Split them into topics', note: 'So you can study one at a time and see what is left', action: 'Find topics', done: false, onGo: () => onOpen('mindmap') }
      : { title: 'Read a summary', note: 'The key points from your notes', action: 'Summarise', done: false, onGo: () => onOpen('summary') },
    { title: 'Test yourself', note: 'A short quiz shows what you already know', action: 'Take a quiz', done: Boolean(numbers?.lastQuiz), onGo: () => onOpen('quiz') },
  ];
  // Until there are notes, everything else would only be made from nothing.
  const steps = hasNotes ? stepsFor(numbers, onAccount, weak, daysUntil(subject.examDate)).filter(s => hasTopics || s.tab !== 'quiz') : [];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {hasTopics && <StudyNext progress={progress!} onExam={() => onOpen('exam')} onSummary={onSummary} onPractise={onPractise} />}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {waiting ? <div className="h-[320px] rounded-panel bg-panel" role="status" aria-label="Loading topics" />
          : hasTopics ? <Topics progress={progress!} onSummary={onSummary} onPractise={onPractise} /> : <StartHere steps={start} />}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 xl:pt-5">
          {steps.length > 0 && <ToDo steps={steps} onOpen={onOpen} />}
          <Timetable examDate={subject.examDate} schedule={subject.schedule ?? []} onExamDate={workspace.setExamDate} onSchedule={workspace.setSchedule} />
        </div>
      </div>
    </div>
  );
};
