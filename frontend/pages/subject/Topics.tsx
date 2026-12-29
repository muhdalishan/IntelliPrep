import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Button, Card, cn, ProgressBar } from '../../components/UIComponents';
import { SubjectProgress } from '../../hooks/useSubjectProgress';
import { ChapterMastery, TopicMastery } from '../../services/masteryService';

export interface TopicActions { onSummary: (topic: string) => void; onPractise: (topic: string) => void }

/** How a topic is going, in words. */
export const standing = (topic: TopicMastery) => (topic.attempts ? `${topic.correct} of ${topic.attempts} questions right` : 'Not practised yet');

const TopicRow: React.FC<{ topic: TopicMastery; learned: boolean; next: boolean } & TopicActions> = ({ topic, learned, next, onSummary, onPractise }) => (
  <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3.5">
    <span aria-hidden="true" className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full', learned ? 'bg-done text-on shadow-[inset_0_0_0_1px_rgb(var(--line))]' : next ? 'bg-here' : 'shadow-[inset_0_0_0_2px_rgb(var(--muted))]')}>
      {learned && <Check className="h-[18px] w-[18px]" strokeWidth={2.25} />}
    </span>
    <span className="min-w-0 flex-1 basis-44 leading-[1.3]">
      <span className="block font-medium [overflow-wrap:anywhere]">{topic.topic}</span>
      <span className="block text-[15px] text-muted">{learned ? 'Learned' : next ? 'Study this next' : standing(topic)}</span>
    </span>
    <span className="flex gap-1 max-sm:w-full max-sm:pl-8">
      <Button size="sm" variant="ghost" onClick={() => onSummary(topic.topic)} aria-label={`Summary of ${topic.topic}`}>Summary</Button>
      <Button size="sm" variant="secondary" onClick={() => onPractise(topic.topic)} aria-label={`Practise ${topic.topic}`}>Practise</Button>
    </span>
  </li>
);

const Chapter: React.FC<{ chapter: ChapterMastery; done: Set<string>; next: string | null; startOpen: boolean } & TopicActions> = ({ chapter, done, next, startOpen, ...actions }) => {
  const [open, setOpen] = useState(startOpen);
  const learned = chapter.topics.filter(t => done.has(t.topic)).length;
  const all = learned === chapter.topics.length;
  return (
    <li className="border-t border-line first:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-4 rounded-item py-4 text-left">
        <span className="min-w-0 flex-1 text-[19px] font-medium leading-[1.3] [overflow-wrap:anywhere]">{chapter.name}</span>
        <span className="shrink-0 text-muted">{all ? 'All learned' : `${learned} of ${chapter.topics.length} learned`}</span>
        <ChevronDown aria-hidden="true" className={cn('h-5 w-5 shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')} strokeWidth={1.75} />
      </button>
      {open && <ul className="pb-3 sm:pl-5">{chapter.topics.map(t => <TopicRow key={t.topic} topic={t} learned={done.has(t.topic)} next={t.topic === next} {...actions} />)}</ul>}
    </li>
  );
};

/** Every topic by name, under its chapter, with how it is going. The owner found unnamed circles unreadable here. */
export const Topics: React.FC<{ progress: SubjectProgress } & TopicActions> = ({ progress, ...actions }) => {
  const chapters = progress.mastery?.chapters ?? [];
  const done = new Set(progress.topics.filter(t => t.state === 'done').map(t => t.name));
  const current = chapters.find(c => c.topics.some(t => t.topic === progress.next)) ?? chapters[0];
  return (
    <Card role="region" aria-labelledby="topics-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="topics-title">Topics</h2>
        <p className="text-muted">{progress.readiness}% ready, {done.size} of {progress.topics.length} learned</p>
      </div>
      <ProgressBar value={done.size / progress.topics.length * 100} label="Topics learned" />
      <ul className="mt-4">
        {chapters.map(c => <Chapter key={c.name} chapter={c} done={done} next={progress.next} startOpen={c === current} {...actions} />)}
      </ul>
    </Card>
  );
};
