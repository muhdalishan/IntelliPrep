import React from 'react';
import { Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { TopicVideos } from '../../components/TopicVideos';
import { Button, Card, EmptyState, IconButton, SectionHead } from '../../components/UIComponents';
import { WeakItem } from '../../hooks/useWeakTopics';
import { Weak } from './useQuiz';

const FROM: Record<WeakItem['origin'], string> = { quiz: 'From a quiz', flashcard: 'From a flashcard', exam: 'From an exam', manual: 'Added by you' };

const history = ({ origin, misses, date }: WeakItem) =>
  misses ? `${FROM[origin]}, missed ${misses === 1 ? 'once' : `${misses} times`}, last ${date}` : `${FROM[origin]}, ${date === 'Just now' ? 'just now' : date}`;

const askNova = (topic: string) =>
  window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message: `Can you explain this weak area with a simple example: ${topic}` } }));

export const WeakTopics: React.FC<{ subjectId: string; onAccount: boolean; weak: Weak; onPractise: (topic?: string) => void }> = ({ subjectId, onAccount, weak, onPractise }) => {
  const navigate = useNavigate();
  const chapters = onAccount && <Button variant="secondary" onClick={() => navigate(`/progress?subject=${subjectId}`)}>See all chapters</Button>;
  if (!weak.topics.length) return (
    <Card><EmptyState pose="celebrating" title="No weak topics" note="What you get wrong in a quiz or exam shows up here" action={<><Button onClick={() => onPractise()}>Take a quiz</Button>{chapters}</>} /></Card>
  );
  return (
    <Card>
      <SectionHead title={`${weak.topics.length} to go over`} note="Three right answers in a row clear a topic" action={chapters} />
      <ul>
        {weak.topics.map(topic => (
          <li key={topic.id} className="border-t border-line py-5 first:border-0">
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
              <div className="min-w-0 flex-1 basis-72">
                <h3 className="text-[20px] [overflow-wrap:anywhere]">{topic.name}</h3>
                <p className="mt-0.5 text-[16px] text-muted">{history(topic)}</p>
                <p className="mt-2 max-w-[40em] [overflow-wrap:anywhere]">{topic.reviewIdea}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => onPractise(topic.name)}>Practise</Button>
                <Button size="sm" variant="secondary" onClick={() => askNova(topic.name)}>Ask Nova</Button>
                <IconButton size="sm" variant="secondary" icon={Check} label={`Mark ${topic.name} as learned`} onClick={() => weak.clear(topic.id)} />
              </div>
            </div>
            <TopicVideos topic={topic.name} className="mt-3" />
          </li>
        ))}
      </ul>
    </Card>
  );
};
