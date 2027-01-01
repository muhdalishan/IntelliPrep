import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, MessageCircle } from 'lucide-react';
import { RowMenu } from './RowMenu';
import { Button, Card, cn, EmptyState, ProgressBar, Working } from './UIComponents';
import { notify } from './Feedback';
import { AnswerOptions } from './study/AnswerOptions';
import { askNova, ResultHead } from './study/ResultHead';
import { Step, StepTube } from './study/StepTube';
import { useStartInView } from './study/useStartInView';
import { useQuietOwl } from '../hooks/useQuietOwl';
import {
  AdaptiveAnswer, AdaptiveQuestion, AdaptiveSummary, AnswerCheck, LEVEL_LABEL, Level,
  adaptiveSummary, checkAdaptiveAnswer, nextAdaptiveQuestion,
} from '../services/adaptiveService';

const QUESTIONS = 10;
const LEVEL_ORDER: Level[] = ['easy', 'medium', 'hard', 'very_hard'];

const LevelMeter: React.FC<{ level: Level }> = ({ level }) => (
  <div className="flex items-center gap-2.5 text-[15px]" role="img" aria-label={`Difficulty: ${LEVEL_LABEL[level]}`}>
    <span className="text-muted">{LEVEL_LABEL[level]}</span>
    <span className="flex gap-1">
      {LEVEL_ORDER.map((l, i) => (
        <span key={l} className={cn('h-2 w-2 rounded-full transition-colors duration-200', i <= LEVEL_ORDER.indexOf(level) ? 'bg-ink' : 'shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]')} />
      ))}
    </span>
  </div>
);

/**
 * A 10-question exam that gets harder after two right answers in a row and easier after two
 * wrong, leaning on weak topics. The correct answer comes from the server only
 * after the student answers.
 */
export const AdaptiveExam: React.FC<{
  /** Attached notes (may be empty) and a typed topic; at least one is set. */
  material: { text: string; focus?: string; subjectId?: string };
  weakTopics: string[];
  onMissed: (topic: string, explanation: string) => void;
  onFinished: (summary: AdaptiveSummary) => void;
  onExit: () => void;
}> = ({ material, weakTopics, onMissed, onFinished, onExit }) => {
  const navigate = useNavigate();
  const [history, setHistory] = useState<AdaptiveAnswer[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const [current, setCurrent] = useState<AdaptiveQuestion | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [result, setResult] = useState<AnswerCheck | null>(null);
  const [summary, setSummary] = useState<AdaptiveSummary | null>(null);
  useQuietOwl(!summary);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const next = useRef<HTMLDivElement>(null);

  const loadNext = async (nextHistory: AdaptiveAnswer[], nextAsked: string[]) => {
    setBusy(true);
    setFailed(false);
    setChosen(null);
    setResult(null);
    try {
      const question = await nextAdaptiveQuestion(material.text, material.focus, nextHistory, weakTopics, nextAsked, material.subjectId);
      setCurrent(question);
      setAsked([...nextAsked, question.question.question]);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't get the next question.", 'error');
      if (current) setFailed(true);
      else onExit();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    loadNext([], []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The answers lock once one is chosen, so the keyboard moves on to the button that follows.
  useEffect(() => { if (result) next.current?.querySelector('button')?.focus(); }, [result]);

  const answer = async (index: number) => {
    if (!current || result || busy) return;
    setChosen(index);
    setBusy(true);
    try {
      const check = await checkAdaptiveAnswer(current.token, index);
      setResult(check);
      setHistory(prev => [...prev, { topic: check.topic, level: check.level, correct: check.correct }]);
      if (!check.correct) onMissed(check.topic, check.explanation);
      if (check.fixed) notify(`Weak point fixed: ${check.topic}. Three right in a row.`, 'success');
    } catch (error) {
      setChosen(null);
      notify(error instanceof Error ? error.message : "Couldn't check the answer.", 'error');
    } finally {
      setBusy(false);
    }
  };

  const proceed = async () => {
    if (history.length >= QUESTIONS) {
      setBusy(true);
      try {
        const report = await adaptiveSummary(history);
        setSummary(report);
        onFinished(report);
      } catch (error) {
        notify(error instanceof Error ? error.message : "Couldn't build the report.", 'error');
      } finally {
        setBusy(false);
      }
      return;
    }
    loadNext(history, asked);
  };

  const top = useStartInView(summary ? 'results' : current?.token);

  if (summary) {
    const weakest = summary.topics.find(t => t.correct < t.total);
    const openStudio = (tool: 'flashcards' | 'summary' | 'quiz', topic: string) => {
      if (!material.subjectId) return;
      navigate(`/subject/${material.subjectId}?pane=studio&tool=${tool}&focus=${encodeURIComponent(topic)}`);
    };
    const askAbout = ({ topic, correct, total }: AdaptiveSummary['topics'][number]) =>
      askNova(`I got ${correct} of ${total} right on ${topic} in an adaptive mock exam. Explain it simply, then ask me one question to check I understand.`);
    return (
      <Card>
        <div ref={top} />
        <ResultHead
          score={summary.score}
          total={summary.total}
          next={weakest ? `Go over ${weakest.topic} next` : 'All right. Move on to a new topic'}
          actions={weakest ? (
            <>
              {material.subjectId
                ? <Button onClick={() => openStudio('flashcards', weakest.topic)}>Review flashcards</Button>
                : <Button onClick={() => askAbout(weakest)}>Ask Ollie</Button>}
              <Button variant="secondary" onClick={onExit}>Done</Button>
              {material.subjectId && <RowMenu label={`More for ${weakest.topic}`} items={[
                { label: 'Summary', icon: FileText, onSelect: () => openStudio('summary', weakest.topic) },
                { label: 'Ask Ollie', icon: MessageCircle, onSelect: () => askAbout(weakest) },
              ]} />}
            </>
          ) : <Button onClick={onExit}>Done</Button>}
        >
          <p>Highest level {LEVEL_LABEL[summary.highest_level].toLowerCase()}, finished at {LEVEL_LABEL[summary.final_level].toLowerCase()}</p>
          {weakest && <p>Missed topics were added to your weak topics</p>}
        </ResultHead>
        <h2 className="mb-2 mt-10">By topic, weakest first</h2>
        <ul>
          {summary.topics.map(t => (
            <li key={t.topic} className="border-t border-line py-4 first:border-0">
              <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="min-w-0 [overflow-wrap:anywhere]">{t.topic}</h3>
                <div className="flex items-center gap-2">
                  {material.subjectId && t.correct < t.total && (
                    <Button size="sm" variant="ghost" onClick={() => openStudio('quiz', t.topic)}>Practice quiz</Button>
                  )}
                  <span className="shrink-0 tabular-nums">{t.correct}/{t.total}</span>
                </div>
              </div>
              <ProgressBar value={(t.correct / t.total) * 100} label={`${t.topic}: ${t.correct} of ${t.total} right`} />
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  const number = Math.min(history.length + (result ? 0 : 1), QUESTIONS);
  const steps = Array.from({ length: QUESTIONS }, (_, i): Step => {
    const past = history[i];
    if (i === number - 1 && !result) return { state: 'now', label: `Question ${i + 1}` };
    if (!past) return { state: 'ahead', label: `Question ${i + 1}, to come` };
    return { state: past.correct ? 'done' : 'missed', label: `Question ${i + 1}, ${past.correct ? 'right' : 'wrong'}` };
  });
  const writing = busy && chosen === null;

  return (
    <Card>
      <div ref={top} className="[container-type:inline-size]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p className="font-medium">Question {number} of {QUESTIONS}</p>
          <div className="flex items-center gap-4">
            {current && <LevelMeter level={result?.level ?? current.level} />}
            <Button variant="ghost" size="sm" onClick={onExit}>End exam</Button>
          </div>
        </div>
        <StepTube label="Questions" steps={steps} />

        {failed ? (
          <EmptyState pose="oops" title="Couldn't get the next question" note="Your answers so far are kept" action={<Button onClick={() => loadNext(history, asked)}>Try again</Button>} />
        ) : writing || !current ? (
          <Working title={current ? 'Writing the next question' : 'Writing your first question'} />
        ) : (
          <>
            <div className="py-6" aria-live="polite">
              {current.focus_topic && !result && <p className="mb-3 text-muted">On a weak topic: {current.focus_topic}</p>}
              <h2 className="max-w-[24em] leading-[1.3] [overflow-wrap:anywhere] lg:text-[24px]">{current.question.question}</h2>
            </div>
            <AnswerOptions key={current.token} options={current.question.options} chosen={chosen} onChoose={answer} correct={result?.correct_index} checking={busy && !result} />
            <div ref={next} aria-live="polite">
              {result && (
                <div className="animate-in mt-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
                  <div className="min-w-0 max-w-[40em] flex-1 basis-72">
                    <p className="text-[20px] font-medium">{result.correct ? 'Correct' : 'Not this one'}</p>
                    <p className="mt-1.5 text-muted">{result.explanation}</p>
                  </div>
                  <Button onClick={proceed} isLoading={busy}>{history.length >= QUESTIONS ? 'See my results' : 'Next question'}</Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
};
