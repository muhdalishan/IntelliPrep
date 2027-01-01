import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card } from './UIComponents';
import { confirmAction, notify } from './Feedback';
import { AnswerOptions } from './study/AnswerOptions';
import { QuizResults } from './study/QuizResults';
import { useQuietOwl } from '../hooks/useQuietOwl';
import { LoadState, SavedPanel, SavedRow } from './study/SavedPanel';
import { StepTube } from './study/StepTube';
import { useStartInView } from './study/useStartInView';
import { AttemptResult, deleteQuiz, getQuiz, isMockExam, lastQuizzes, listQuizzes, QuizSummary, SavedQuiz, savedAt, submitAttempt } from '../services/studyService';

/**
 * Takes a quiz saved to the account. The server keeps the answers until the attempt is
 * submitted, then scores it, explains every question and adds missed topics to weak topics.
 */
export const SavedQuizRunner: React.FC<{
  quiz: SavedQuiz;
  onFinished: (result: AttemptResult) => void;
  onExit: () => void;
}> = ({ quiz, onFinished, onExit }) => {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  useQuietOwl(!result);
  const started = useRef(Date.now());

  const questions = quiz.questions;
  const question = questions[index];
  const chosen = answers[question?.id];
  const last = index === questions.length - 1;
  const skipped = questions.length - Object.keys(answers).length;

  const submit = async () => {
    setSubmitting(true);
    try {
      const attempt = await submitAttempt(
        quiz.id,
        questions.map(q => ({ question_id: q.id, chosen_index: answers[q.id] ?? null })),
        Math.round((Date.now() - started.current) / 1000),
      );
      setResult(attempt);
      onFinished(attempt);
    } catch (error) {
      notify(`Couldn't submit the quiz. ${error instanceof Error ? error.message : ''}`, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const top = useStartInView(result ? 'results' : index);

  const again = () => {
    setIndex(0);
    setAnswers({});
    setResult(null);
    started.current = Date.now();
  };

  if (result) return <div ref={top}><QuizResults quiz={quiz} result={result} onAgain={again} onExit={onExit} /></div>;

  return (
    <Card>
      <div ref={top}>
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p>Question {index + 1} of {questions.length}</p>
            <p className="truncate text-[15px] text-muted">{quiz.title}</p>
          </div>
          <Button variant="ghost" size="sm" className="-mr-3.5 -mt-1" onClick={onExit}>Exit</Button>
        </div>
        <StepTube
          label="Questions"
          onPick={setIndex}
          steps={questions.map((q, i) => {
            const answered = answers[q.id] !== undefined;
            return { state: i === index ? 'now' : answered ? 'done' : 'ahead', label: `Question ${i + 1}${answered ? ', answered' : ''}`, content: i + 1 };
          })}
        />
        <div className="pb-5 pt-7" aria-live="polite">
          {index === 0 && (quiz.focused_on?.length ?? 0) > 0 && <p className="mb-2 text-[15px] text-muted">On your weak points{quiz.focused_on!.join() !== quiz.title && `: ${quiz.focused_on!.join(', ')}`}</p>}
          <h2 className="max-w-[32em] text-[22px] leading-[1.3] [overflow-wrap:anywhere] lg:text-[24px]">{question.question}</h2>
        </div>
        <AnswerOptions key={question.id} select options={question.options} chosen={chosen ?? null} onChoose={i => setAnswers(a => ({ ...a, [question.id]: i }))} />
        <div className="mt-6 flex max-w-[46em] items-center justify-between gap-3">
          <Button variant="ghost" className="-ml-4" disabled={index === 0} onClick={() => setIndex(i => i - 1)}>Back</Button>
          <p className="hidden text-[15px] text-muted sm:block">Answers are shown when you finish</p>
          {last
            ? <Button isLoading={submitting} onClick={submit}>{skipped ? `Finish (${skipped} skipped)` : 'Finish quiz'}</Button>
            : <Button onClick={() => setIndex(i => i + 1)}>{chosen === undefined ? 'Skip' : 'Next question'}</Button>}
        </div>
      </div>
    </Card>
  );
};

/** Quizzes saved to the account for this subject, with their scores. */
export const SavedQuizList: React.FC<{
  subjectId: string;
  refreshKey: number;
  onOpen: (quiz: SavedQuiz) => void;
}> = ({ subjectId, refreshKey, onOpen }) => {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>(() => (lastQuizzes(subjectId) ?? []).filter(q => !isMockExam(q)));
  const [state, setState] = useState<LoadState>(() => (lastQuizzes(subjectId) ? 'ready' : 'loading'));
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(() => {
    listQuizzes(subjectId).then(list => { setQuizzes(list.filter(q => !isMockExam(q))); setState('ready'); }).catch(() => setState('failed'));
  }, [subjectId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const open = async (id: string) => {
    setOpening(id);
    try {
      onOpen(await getQuiz(id));
    } catch (error) {
      notify(`Couldn't open the quiz. ${error instanceof Error ? error.message : ''}`, 'error');
    } finally {
      setOpening(null);
    }
  };

  const remove = async (quiz: QuizSummary) => {
    const ok = await confirmAction({
      title: `Delete "${quiz.title}"?`,
      message: 'The quiz and its scores will be deleted. Weak topics stay.',
      confirmLabel: 'Delete quiz',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteQuiz(quiz.id);
      setQuizzes(list => list.filter(q => q.id !== quiz.id));
    } catch (error) {
      notify(`Couldn't delete the quiz. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  return (
    <SavedPanel title="Your quizzes" state={state} onRetry={load}>
      {quizzes.map(quiz => (
        <SavedRow key={quiz.id} title={quiz.title} onDelete={() => remove(quiz)} action={quiz.attempts === 0 ? 'Start' : 'Retake'}
          onOpen={() => { void open(quiz.id); }} opening={opening === quiz.id}
          note={`${quiz.attempts === 0 ? 'Not taken yet' : `Best ${quiz.best_score}/${quiz.question_count}`}, ${savedAt(quiz.created_at)}`} />
      ))}
    </SavedPanel>
  );
};
