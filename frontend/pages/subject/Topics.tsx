import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Tube } from '../../components/Tube';
import { Button, cn } from '../../components/UIComponents';
import { SubjectProgress } from '../../hooks/useSubjectProgress';
import { ChapterMastery, TopicMastery } from '../../services/masteryService';

export interface TopicActions { onSummary: (topic: string) => void; onPractise: (topic: string) => void }

/** How a topic is going, in words. */
export const standing = (topic: TopicMastery) => (topic.attempts ? `${topic.correct} of ${topic.attempts} questions right` : 'Not practised yet');

const TopicRow: React.FC<{ topic: TopicMastery; learned: boolean; next: boolean } & TopicActions> = ({ topic, learned, next, onSummary, onPractise }) => (
  <li className="flex flex-wrap items-center gap-x-3 py-2">
    <span aria-hidden="true" className="grid w-3 shrink-0 place-items-center">
      <span className={cn('rounded-full', learned ? 'h-2.5 w-2.5 bg-ink' : next ? 'h-3 w-3 bg-here' : 'h-2.5 w-2.5 shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]')} />
    </span>
    <span className="min-w-0 flex-1 basis-44 leading-[1.35]">
      <span className="block [overflow-wrap:anywhere]">{topic.topic}</span>
      <span className="block text-[15px] text-muted">{learned ? 'Learned' : next ? 'Study this next' : standing(topic)}</span>
    </span>
    <span className="-mr-3.5 flex max-sm:ml-2.5 max-sm:w-full">
      <Button size="sm" variant="ghost" onClick={() => onSummary(topic.topic)} aria-label={`Summary of ${topic.topic}`}>Summary</Button>
      <Button size="sm" variant="ghost" onClick={() => onPractise(topic.topic)} aria-label={`Practise ${topic.topic}`}>Practise</Button>
    </span>
  </li>
);

const Chapter: React.FC<{ chapter: ChapterMastery; done: Set<string>; next: string | null; startOpen: boolean } & TopicActions> = ({ chapter, done, next, startOpen, ...actions }) => {
  const [open, setOpen] = useState(startOpen);
  const learned = chapter.topics.filter(t => done.has(t.topic)).length;
  return (
    <li className="border-t border-line first:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-12 w-full items-center gap-3 rounded-item py-2.5 text-left">
        <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{chapter.name}</span>
        <span className="shrink-0 text-[15px] text-muted">{learned === chapter.topics.length ? 'All learned' : `${learned} of ${chapter.topics.length}`}</span>
        <ChevronDown aria-hidden="true" className={cn('h-[18px] w-[18px] shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')} strokeWidth={1.75} />
      </button>
      {open && <ul className="pb-3">{chapter.topics.map(t => <TopicRow key={t.topic} topic={t} learned={done.has(t.topic)} next={t.topic === next} {...actions} />)}</ul>}
    </li>
  );
};

/**
 * The subject as one line up to the exam. A dot on its own can't be read, so picking one names it
 * underneath, and every topic by name is one click away.
 */
export const Topics: React.FC<{ progress: SubjectProgress } & TopicActions> = ({ progress, ...actions }) => {
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const chapters = progress.mastery?.chapters ?? [];
  const done = new Set(progress.topics.filter(t => t.state === 'done').map(t => t.name));
  const current = chapters.find(c => c.topics.some(t => t.topic === progress.next)) ?? chapters[0];
  const topic = chapters.flatMap(c => c.topics).find(t => t.topic === picked);
  return (
    <section aria-label="Topics">
      <Tube topics={progress.topics} examDate={progress.examDate} label="Topics up to the exam" onPick={t => setPicked(now => (now === t.name ? null : t.name))} />
      {topic && !all && <ul aria-live="polite" className="mt-2"><TopicRow topic={topic} learned={done.has(topic.topic)} next={topic.topic === progress.next} {...actions} /></ul>}
      <div className="mt-2 flex items-center justify-between gap-4 text-[15px]">
        <p className="text-muted">{done.size} of {progress.topics.length} topics learned</p>
        <Button variant="ghost" size="sm" className="-mr-3.5" aria-expanded={all} onClick={() => setAll(!all)}>
          All topics<ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform duration-200', all && 'rotate-180')} strokeWidth={2} />
        </Button>
      </div>
      {all && (
        <ul className="mt-2">
          {chapters.map(c => <Chapter key={c.name} chapter={c} done={done} next={progress.next} startOpen={c === current} {...actions} />)}
        </ul>
      )}
    </section>
  );
};
