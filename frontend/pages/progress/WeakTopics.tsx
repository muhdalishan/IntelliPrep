import React from 'react';
import { Check, FileText, Layers, MessageCircle } from 'lucide-react';
import { RowMenu } from '../../components/RowMenu';
import { TopicVideos } from '../../components/TopicVideos';
import { Button } from '../../components/UIComponents';
import { useWeakTopics, WeakItem } from '../../hooks/useWeakTopics';
import { isAccountSubjectId } from '../../services/workspaceService';
import { askNova } from './actions';

export type StudioTool = 'flashcards' | 'summary' | 'quiz';

const FROM: Record<WeakItem['origin'], string> = { quiz: 'From a quiz', flashcard: 'From a flashcard', exam: 'From an exam', manual: 'Added by you' };

const historyOf = ({ origin, misses, date }: WeakItem) =>
  misses ? `${FROM[origin]}, missed ${misses === 1 ? 'once' : `${misses} times`}, last ${date}` : `${FROM[origin]}, ${date === 'Just now' ? 'just now' : date}`;

/** What the student got wrong before, until three right answers in a row clear it. */
export const WeakTopics: React.FC<{ subjectId: string; onStudio: (tool: StudioTool, topic?: string) => void }> = ({ subjectId, onStudio }) => {
  const weak = useWeakTopics(subjectId, isAccountSubjectId(subjectId));
  if (!weak.topics.length) return <p className="pb-4 text-muted">None right now. Topics you miss in a quiz or mock exam show up here</p>;
  return (
    <>
      <p className="text-[15px] text-muted">Three right answers in a row clear a topic</p>
      <ul>
        {weak.topics.map(topic => (
          <li key={topic.id} className="border-t border-line py-4 first:border-0">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="[overflow-wrap:anywhere]">{topic.name}</h3>
                <p className="text-[15px] text-muted">{historyOf(topic)}</p>
                {topic.reviewIdea && <p className="mt-1 max-w-[40em] [overflow-wrap:anywhere]">{topic.reviewIdea}</p>}
              </div>
              <Button size="sm" variant="ghost" className="text-ink" onClick={() => onStudio('quiz', topic.name)}>Practise</Button>
              <RowMenu label={`More for ${topic.name}`} className="-mr-2" items={[
                { label: 'Flashcards', icon: Layers, onSelect: () => onStudio('flashcards', topic.name) },
                { label: 'Summary', icon: FileText, onSelect: () => onStudio('summary', topic.name) },
                { label: 'Ask Ollie', icon: MessageCircle, onSelect: () => askNova(`Can you explain this weak area with a simple example: ${topic.name}`) },
                { label: 'Mark as learned', icon: Check, onSelect: () => weak.clear(topic.id) },
              ]} />
            </div>
            <TopicVideos topic={topic.name} className="mt-2" />
          </li>
        ))}
      </ul>
    </>
  );
};
