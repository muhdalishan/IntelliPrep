import React from 'react';
import { X } from 'lucide-react';
import { SubjectMastery } from '../../services/masteryService';
import { Button, IconButton } from '../UIComponents';
import { LEVEL, MapNode, stateOf } from './tree';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** How well the student knows it, in a line or two. */
const Facts: React.FC<{ node: MapNode; subject: SubjectMastery }> = ({ node, subject }) => {
  if (node.kind === 'sub') return null;
  const topic = node.topic;
  const chapter = node.kind === 'chapter' ? subject.chapters.find(c => c.name === node.label) : undefined;
  const status = node.status ?? 'untested';
  const more = topic && topic.attempts > 0 && [
    `${topic.correct} of ${topic.attempts} right overall`, topic.streak > 1 && `${topic.streak} in a row`,
    topic.trend !== 'steady' && topic.trend, topic.fixed && 'weak point fixed',
  ].filter(Boolean).join(', ');
  return (
    <div className="mt-3 grid gap-1 text-[16px] text-muted">
      <p className="text-ink">
        {stateOf(status) === 'hollow' ? 'Not in a quiz or exam yet' : <>
          <span className="font-medium">{LEVEL[status]}</span>
          {topic && `, ${percent(topic.score)} of your last ${Math.min(topic.attempts, 5)} answers right`}
          {chapter && chapter.tested > 0 && `, ${percent(chapter.score)} right lately`}
        </>}
      </p>
      {chapter && <p>{chapter.tested} of {chapter.total} topics tested</p>}
      {more && <p>{more}</p>}
      {topic && topic.subtopics.length > 0 && <p className="max-sm:hidden">Covers {topic.subtopics.join(', ')}</p>}
    </div>
  );
};

/** What to do with the chosen part of the map. */
export const NodePanel: React.FC<{
  node: MapNode; subject: SubjectMastery; onClose: () => void;
  onPractise: (topic: string) => void; onSummary: (topic: string) => void;
}> = ({ node, subject, onClose, onPractise, onSummary }) => {
  const focus = node.kind === 'sub' ? `${node.parentTopic}: ${node.label}` : node.label;
  const askNova = () => window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message: node.kind === 'chapter'
    ? `Give me a short overview of the chapter "${node.label}" in ${subject.name}, with its key ideas.`
    : `Explain "${focus}" (${subject.name}) simply, with an example.` } }));
  return (
    <section aria-label={node.label} className="animate-in max-h-full overflow-y-auto rounded-[28px] bg-field p-5" onPointerDown={e => e.stopPropagation()}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="text-[16px] text-muted">{node.kind === 'chapter' ? 'Chapter' : node.kind === 'topic' ? node.chapter : `${node.chapter}, ${node.parentTopic}`}</p>
          <h3 className="text-[20px]">{node.label}</h3>
        </div>
        <IconButton label="Close" icon={X} size="sm" className="-mr-2 -mt-1.5 hover:bg-line" onClick={onClose} />
      </div>
      <Facts node={node} subject={subject} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" className="max-sm:px-3.5" onClick={() => onPractise(focus)}>Practise</Button>
        <Button size="sm" variant="secondary" className="bg-panel max-sm:px-3.5" onClick={askNova}>Ask Nova</Button>
        <Button size="sm" variant="secondary" className="bg-panel max-sm:px-3.5" onClick={() => onSummary(focus)}>Summary</Button>
      </div>
    </section>
  );
};
