import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { apiFetch } from '../../services/apiClient';
import { notesPayload } from '../../services/aiService';
import { logStudyDay } from '../../services/studyStore';
import type { AttemptResult, QuizSummary, SavedQuiz } from '../../services/studyService';
import { QuizQuestion } from '../../types';
import { Material } from './useMaterial';
import { addMissed, Weak } from './useQuiz';

export interface ExamResult { questions: QuizQuestion[]; answers: Record<string, number>; score: number }
export interface ExamRoomQuestion { id: string; question: string; options: string[] }

export interface LocalMockAttempt {
  id: string;
  title: string;
  score: number;
  total: number;
  minutes: number;
  date: string;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

/** Legacy hook kept backwards-compatible for existing imports. */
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

/**
 * Standalone Timed Mock Exam hook decoupled from Studio quizzes.
 * Generates fresh questions (5/10/15), runs in ExamRoom, and submits account attempts with
 * `source: "exam"` so scores persist and Mastery records origin as "exam".
 */
export const useMockExam = (
  subjectId: string,
  subjectName: string,
  onAccount: boolean,
  material: Material,
  weak: Weak,
) => {
  const [minutes, setMinutes] = useState(10);
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(10);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const [savedQuiz, setSavedQuiz] = useState<SavedQuiz | null>(null);
  const [savedResult, setSavedResult] = useState<AttemptResult | null>(null);
  const [localQuestions, setLocalQuestions] = useState<QuizQuestion[]>([]);
  const [localResult, setLocalResult] = useState<ExamResult | null>(null);

  const [accountHistory, setAccountHistory] = useState<QuizSummary[]>([]);
  const [historyState, setHistoryState] = useState<'loading' | 'ready' | 'failed'>(onAccount ? 'loading' : 'ready');
  const [localHistory, setLocalHistory] = usePersistentState<LocalMockAttempt[]>(`ip_mock_exams_${subjectId}`, () => []);

  const refreshHistory = useCallback(() => {
    if (!onAccount) {
      setHistoryState('ready');
      return;
    }
    setHistoryState('loading');
    apiFetch<QuizSummary[]>(`/quiz/quizzes?subject_id=${encodeURIComponent(subjectId)}`)
      .then(list => {
        setAccountHistory(list.filter(item => item.title.toLowerCase().startsWith('mock exam')));
        setHistoryState('ready');
      })
      .catch(() => setHistoryState('failed'));
  }, [onAccount, subjectId]);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const startClock = (mins: number) => {
    const now = Date.now();
    setAnswers({});
    setSavedResult(null);
    setLocalResult(null);
    setStartedAt(now);
    setSecondsLeft(mins * 60);
    setEndsAt(now + mins * 60_000);
  };

  const generateAndStart = async () => {
    if (!material.ready || busy) return;
    setBusy(true);
    const label = material.titleFor('mock exam');
    const title = label.toLowerCase().startsWith('mock exam') ? label.slice(0, 120) : `Mock exam: ${label}`.slice(0, 120);
    try {
      if (onAccount) {
        const docIds = (await material.documentIds()) ?? [];
        const created = await apiFetch<SavedQuiz>('/quiz/quizzes', json('POST', {
          subject_id: subjectId,
          text: notesPayload(material.source.text).slice(0, 60_000),
          focus: material.source.focus?.trim() ? material.source.focus.trim().slice(0, 500) : undefined,
          count: questionCount,
          title,
          source_document_ids: docIds,
        }));
        setSavedQuiz(created);
        setLocalQuestions([]);
        startClock(minutes);
      } else {
        const { questions: generated } = await apiFetch<{
          questions: { question: string; options: string[]; correct_index: number; explanation: string; topic: string }[];
        }>('/quiz/generate', json('POST', {
          text: notesPayload(material.source.text).slice(0, 60_000),
          focus: material.source.focus?.trim() ? material.source.focus.trim().slice(0, 500) : undefined,
          count: questionCount,
          weak_topics: weak.topics.map(w => w.name).slice(0, 10).map(t => t.slice(0, 120)),
        }));
        const made: QuizQuestion[] = generated.map((q, index) => ({
          id: `mock-${Date.now()}-${index}`,
          question: q.question,
          options: q.options,
          correctIndex: q.correct_index,
          explanation: q.explanation,
          topic: q.topic,
        }));
        if (!made.length) {
          notify("Couldn't write exam questions. Try picking a note or typing a topic.", 'error');
          return;
        }
        setSavedQuiz(null);
        setLocalQuestions(made);
        startClock(minutes);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't start the mock exam.", 'error');
    } finally {
      setBusy(false);
    }
  };

  const retakeSaved = async (quizId: string) => {
    setBusy(true);
    try {
      const quiz = await apiFetch<SavedQuiz>(`/quiz/quizzes/${encodeURIComponent(quizId)}`);
      setSavedQuiz(quiz);
      setLocalQuestions([]);
      startClock(minutes);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't open that mock exam.", 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteSaved = async (quizId: string) => {
    try {
      await apiFetch<void>(`/quiz/quizzes/${encodeURIComponent(quizId)}`, json('DELETE'));
      setAccountHistory(list => list.filter(item => item.id !== quizId));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't delete that mock exam.", 'error');
    }
  };

  const deleteLocalHistory = (attemptId: string) => {
    setLocalHistory(list => list.filter(item => item.id !== attemptId));
  };

  const finish = async () => {
    if (submitting) return;
    const elapsedS = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 1000)) : undefined;
    setEndsAt(null);
    logStudyDay();

    if (onAccount && savedQuiz) {
      setSubmitting(true);
      try {
        const result = await apiFetch<AttemptResult>(
          `/quiz/quizzes/${encodeURIComponent(savedQuiz.id)}/attempts`,
          json('POST', {
            answers: savedQuiz.questions.map(q => ({ question_id: q.id, chosen_index: answers[q.id] ?? null })),
            time_taken_s: elapsedS,
            source: 'exam',
          }),
        );
        setSavedResult(result);
        weak.refresh();
        refreshHistory();
      } catch (error) {
        notify(error instanceof Error ? error.message : "Couldn't submit your mock exam.", 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const score = localQuestions.filter(q => answers[q.id] === q.correctIndex).length;
    setLocalResult({ questions: localQuestions, answers, score });
    localQuestions.filter(q => answers[q.id] !== q.correctIndex).forEach(q => addMissed(weak, q, 'exam', false));
    setLocalHistory(all => [{
      id: crypto.randomUUID(),
      title: material.titleFor('mock exam') || `${subjectName} mock exam`,
      score,
      total: localQuestions.length,
      minutes,
      date: new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    }, ...all].slice(0, 20));
  };

  const finishNow = useRef(finish);
  finishNow.current = finish;

  useEffect(() => {
    if (endsAt === null) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) void finishNow.current();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  const roomQuestions: ExamRoomQuestion[] = savedQuiz ? savedQuiz.questions : localQuestions;

  return {
    minutes,
    setMinutes,
    questionCount,
    setQuestionCount,
    busy,
    submitting,
    running: endsAt !== null && roomQuestions.length > 0,
    secondsLeft,
    answers,
    roomQuestions,
    savedQuiz,
    savedResult,
    localResult,
    accountHistory,
    historyState,
    localHistory,
    refreshHistory,
    generateAndStart,
    retakeSaved,
    deleteSaved,
    deleteLocalHistory,
    answer: (questionId: string, option: number) => setAnswers(all => ({ ...all, [questionId]: option })),
    finish,
    leave: () => { setEndsAt(null); setStartedAt(null); },
    retryCurrent: () => {
      if (roomQuestions.length) startClock(minutes);
    },
    clearResult: () => { setSavedResult(null); setLocalResult(null); },
  };
};

export type MockExam = ReturnType<typeof useMockExam>;
