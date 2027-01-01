import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, ProgressBar } from '../UIComponents';
import { notify } from '../Feedback';
import { askNova } from './ResultHead';
import { fetchTopicDetail, RankedTopic } from '../../services/studyService';
import { createTask } from '../../services/workspaceService';

export const planTitle = (topic: string) => `Revise: ${topic}`;

/** A predicted topic: how likely it is, the past questions behind it, and what to do about it. */
export const LikelyTopic: React.FC<{ subjectId: string; topic: RankedTopic; planned: boolean; onPlanned: (title: string) => void }> = ({ subjectId, topic, planned, onPlanned }) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [questions, setQuestions] = useState<RankedTopic['example_questions'] | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = open && questions ? questions : topic.example_questions;
  const percent = Math.round(topic.confidence * 100);
  const studio = (tool: 'quiz' | 'flashcards' | 'summary') => navigate(`/subject/${subjectId}?pane=studio&tool=${tool}&focus=${encodeURIComponent(topic.topic_name)}`);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && !questions) {
      try {
        setQuestions((await fetchTopicDetail(subjectId, topic.rank)).questions);
      } catch (e) {
        notify(e instanceof Error ? e.message : "Couldn't load the questions.", 'error');
        setOpen(false);
      }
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
    <li className="border-t border-line py-6 first:border-0 first:pt-2">
      <div className="mb-3 flex items-baseline justify-between gap-6">
        <h3 className="min-w-0 text-[21px] [overflow-wrap:anywhere]">{topic.rank}. {topic.topic_name}</h3>
        <span className="shrink-0 text-[21px] font-medium tabular-nums">{percent}% likely</span>
      </div>
      <ProgressBar value={percent} label={`How likely ${topic.topic_name} is`} />
      <p className="mt-2.5 text-muted">Asked in {[...topic.years].sort((a, b) => b - a).join(', ')}, in {Math.round(topic.frequency * 100)}% of papers</p>
      {shown.length > 0 && (
        <ul className="mt-4 grid max-w-[46em] gap-3">
          {shown.map((q, i) => (
            <li key={i} className="grid gap-x-5 sm:grid-cols-[7.5em_minmax(0,1fr)]">
              <span className="text-muted">{q.year}{q.marks ? `, ${q.marks} marks` : ''}</span>
              <span className="[overflow-wrap:anywhere]">{q.text}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => studio('quiz')}>Practice quiz</Button>
        <Button variant="secondary" size="sm" onClick={() => studio('flashcards')}>Flashcards</Button>
        <Button variant="secondary" size="sm" onClick={() => studio('summary')}>Summary</Button>
        <Button variant="secondary" size="sm" onClick={() => askNova(`My exam will likely ask about "${topic.topic_name}". Explain it clearly, then give me one past-paper style question to try.`)}>Ask Nova</Button>
        <Button variant="secondary" size="sm" isLoading={adding} disabled={planned} onClick={addToPlan}>{planned ? 'In your plan' : 'Add to plan'}</Button>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={toggle}>{open ? 'Show fewer' : 'Show all questions'}</Button>
      </div>
    </li>
  );
};
