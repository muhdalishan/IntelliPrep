import React from 'react';
import { useNavigate } from 'react-router-dom';
import { TopicVideos } from '../../components/TopicVideos';
import { ExpandRow } from '../../components/study/ExpandRow';
import { askNova } from '../../components/study/ResultHead';
import { Button, Card, EmptyState, SectionHead } from '../../components/UIComponents';
import { WeakItem } from '../../hooks/useWeakTopics';
import { Weak } from './useQuiz';

const FROM: Record<WeakItem['origin'], string> = { quiz: 'From a quiz', flashcard: 'From a flashcard', exam: 'From an exam', manual: 'Added by you' };

const missed = ({ origin, misses }: WeakItem) => (misses ? `Missed ${misses === 1 ? 'once' : `${misses} times`}` : FROM[origin]);
const lastSeen = ({ origin, date }: WeakItem) => `${FROM[origin]}, ${date === 'Just now' ? 'just now' : date}`;

/** What the student keeps getting wrong. Each opens to what to go over and other ways to study it. */
export const WeakTopics: React.FC<{ subjectId: string; onAccount: boolean; weak: Weak; onPractise: (topic?: string) => void }> = ({ subjectId, onAccount, weak, onPractise }) => {
  const navigate = useNavigate();
  const chapters = onAccount && <Button variant="ghost" size="sm" className={weak.topics.length ? '-ml-3.5 mt-1' : undefined} onClick={() => navigate(`/progress?subject=${subjectId}`)}>See all chapters</Button>;
  if (!weak.topics.length) return (
    <Card><EmptyState pose="celebrating" title="No weak topics" note="What you get wrong in a quiz or exam shows up here" action={<><Button onClick={() => onPractise()}>Take a quiz</Button>{chapters}</>} /></Card>
  );
  return (
    <Card>
      <SectionHead title={`${weak.topics.length} weak topic${weak.topics.length === 1 ? '' : 's'}`} note="Three right answers in a row clear a topic" className="mb-2" />
      <ul>
        {weak.topics.map(topic => (
          <ExpandRow key={topic.id} title={topic.name} note={missed(topic)}
            action={<Button size="sm" variant="ghost" className="-mr-3.5" onClick={() => onPractise(topic.name)} aria-label={`Practise ${topic.name}`}>Practise</Button>}>
            {topic.reviewIdea && <p className="max-w-[40em] [overflow-wrap:anywhere]">{topic.reviewIdea}</p>}
            <p className="text-[15px] text-muted">{lastSeen(topic)}</p>
            <div className="-ml-3.5 mt-2 flex flex-wrap">
              <Button size="sm" variant="ghost" onClick={() => askNova(`Can you explain this weak area with a simple example: ${topic.name}`)}>Ask Ollie</Button>
              <Button size="sm" variant="ghost" onClick={() => weak.clear(topic.id)}>Mark as learned</Button>
            </div>
            <TopicVideos topic={topic.name} />
          </ExpandRow>
        ))}
      </ul>
      {chapters}
    </Card>
  );
};
