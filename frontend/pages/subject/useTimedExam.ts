import { useEffect, useRef, useState } from 'react';
import { logStudyDay } from '../../services/studyStore';
import { QuizQuestion } from '../../types';
import { addMissed, Weak } from './useQuiz';

export interface ExamResult { questions: QuizQuestion[]; answers: Record<string, number>; score: number }

/** A quiz against the clock. Marks itself when the time runs out. */
export const useTimedExam = (questions: QuizQuestion[], onAccount: boolean, weak: Weak) => {
  const [minutes, setMinutes] = useState(10);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ExamResult | null>(null);

  const start = () => {
    setAnswers({});
    setResult(null);
    setSecondsLeft(minutes * 60);
    setEndsAt(Date.now() + minutes * 60_000);
  };

  const finish = () => {
    setEndsAt(null);
    logStudyDay();
    setResult({ questions, answers, score: questions.filter(q => answers[q.id] === q.correctIndex).length });
    questions.filter(q => answers[q.id] !== q.correctIndex).forEach(q => addMissed(weak, q, 'exam', onAccount));
  };
  const finishNow = useRef(finish);
  finishNow.current = finish;

  useEffect(() => {
    if (endsAt === null) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) finishNow.current();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  return {
    minutes, setMinutes, running: endsAt !== null, secondsLeft, answers, result, start, finish,
    answer: (questionId: string, option: number) => setAnswers(all => ({ ...all, [questionId]: option })),
    leave: () => setEndsAt(null),
    clear: () => setResult(null),
  };
};

export type TimedExam = ReturnType<typeof useTimedExam>;
