import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../UIComponents';
import { notify } from '../Feedback';
import { ExpandRow } from './ExpandRow';
import { askNova } from './ResultHead';
import { fetchTopicDetail, RankedTopic } from '../../services/studyService';
import { createTask } from '../../services/workspaceService';

export const planTitle = (topic: string) => `Revise: ${topic}`;

/** A predicted topic and how likely it is. Opens to the past questions behind it and other ways to study it. */
export const LikelyTopic: React.FC<{ subjectId: string; topic: RankedTopic; planned: boolean; onPlanned: (title: string) => void }> = ({ subjectId, topic, planned, onPlanned }) => {
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<RankedTopic['example_questions'] | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = questions ?? topic.example_questions;
  const studio = (tool: 'quiz' | 'flashcards' | 'summary') => navigate(`/subject/${subjectId}?pane=studio&tool=${tool}&focus=${encodeURIComponent(topic.topic_name)}`);

  const loadQuestions = async () => {
    if (questions) return;
    try {
      setQuestions((await fetchTopicDetail(subjectId, topic.rank)).questions);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't load the questions.", 'error');
    }
  };

  const addToPlan = async () => {
    setAdding(true);
    try {
      await createTask(subjectId, planTitle(topic.topic_name));
      onPlanned(planTitle(topic.topic_name));
      notify(`“${topic.topic_name}” added to your plan`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't add it to your plan.", 'error');
    } finally {
      setAdding(false);
    }
  };

  return (
    <ExpandRow
      title={topic.topic_name}
      note={`Asked in ${[...topic.years].sort((a, b) => b - a).join(', ')}`}
      aside={`${Math.round(topic.confidence * 100)}% likely`}
      action={<Button variant="ghost" size="sm" className="-mr-3.5" onClick={() => studio('quiz')} aria-label={`Practise ${topic.topic_name}`}>Practise</Button>}
      onOpen={() => { void loadQuestions(); }}
    >
      {shown.length > 0 && (
        <ul className="grid max-w-[46em] gap-3">
          {shown.map((q, i) => (
            <li key={i} className="grid gap-x-5 sm:grid-cols-[7.5em_minmax(0,1fr)]">
              <span className="text-[15px] text-muted">{q.year}{q.marks ? `, ${q.marks} marks` : ''}</span>
              <span className="[overflow-wrap:anywhere]">{q.text}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[15px] text-muted">In {Math.round(topic.frequency * 100)}% of your papers</p>
      <div className="-ml-3.5 mt-2 flex flex-wrap items-center">
        <Button variant="ghost" size="sm" onClick={() => studio('summary')}>Summary</Button>
        <Button variant="ghost" size="sm" onClick={() => studio('flashcards')}>Flashcards</Button>
        <Button variant="ghost" size="sm" onClick={() => askNova(`My exam will likely ask about "${topic.topic_name}". Explain it clearly, then give me one past-paper style question to try.`)}>Ask Ollie</Button>
        <Button variant="ghost" size="sm" isLoading={adding} disabled={planned} onClick={addToPlan}>{planned ? 'In your plan' : 'Add to plan'}</Button>
      </div>
    </ExpandRow>
  );
};
