import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { apiFetch } from '../../services/apiClient';
import { notesPayload } from '../../services/aiService';
import { logStudyDay } from '../../services/studyStore';
import { isMockExam, lastQuizzes, listQuizzes } from '../../services/studyService';
import type { AttemptResult, QuizSummary, SavedQuiz } from '../../services/studyService';
import { QuizQuestion } from '../../types';
import { Choice, Material } from './useMaterial';
import { addMissed, Weak } from './useQuiz';

export interface ExamResult { questions: QuizQuestion[]; answers: Record<string, number>; score: number }
export interface ExamRoomQuestion { id: string; question: string; options: string[] }

export interface LocalMockAttempt {
  id: string;
  title: string;
  score: number;
  total: number;
  /** 0 for an adaptive exam, which has no clock. */
  minutes: number;
  date: string;
  /** When it was taken, for sorting. */
  at?: string;
  adaptive?: boolean;
  /** Kept so it can be taken again. */
  questions?: QuizQuestion[];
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
  /** The saved exam being opened. */
  const [opening, setOpening] = useState<string | null>(null);
  /** What the exam being taken is called, and how long it runs. */
  const sitting = useRef({ title: '', minutes: 10 });
  /** How long each saved exam runs, kept in this browser. */
  const [lengths, setLengths] = usePersistentState<Record<string, number>>(`ip_exam_minutes_${subjectId}`, () => ({}));
  const [submitting, setSubmitting] = useState(false);
  /** Finished, but the answers haven't reached the server; they are kept so they can be sent again. */
  const [unsent, setUnsent] = useState(false);
  const elapsed = useRef<number | undefined>(undefined);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const [savedQuiz, setSavedQuiz] = useState<SavedQuiz | null>(null);
  const [savedResult, setSavedResult] = useState<AttemptResult | null>(null);
  const [localQuestions, setLocalQuestions] = useState<QuizQuestion[]>([]);
  const [localResult, setLocalResult] = useState<ExamResult | null>(null);

  const [accountHistory, setAccountHistory] = useState<QuizSummary[]>(() => ((onAccount && lastQuizzes(subjectId)) || []).filter(isMockExam));
  const [historyState, setHistoryState] = useState<'loading' | 'ready' | 'failed'>(onAccount && !lastQuizzes(subjectId) ? 'loading' : 'ready');
  const [localHistory, setLocalHistory] = usePersistentState<LocalMockAttempt[]>(`ip_mock_exams_${subjectId}`, () => []);

  const refreshHistory = useCallback(() => {
    if (!onAccount) {
      setHistoryState('ready');
      return;
    }
    listQuizzes(subjectId)
      .then(list => {
        setAccountHistory(list.filter(isMockExam));
        setHistoryState('ready');
      })
      .catch(() => setHistoryState('failed'));
  }, [onAccount, subjectId]);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const startClock = (mins: number, title: string) => {
    sitting.current = { title, minutes: mins };
    const now = Date.now();
    setAnswers({});
    setSavedResult(null);
    setLocalResult(null);
    setUnsent(false);
    setStartedAt(now);
    setSecondsLeft(mins * 60);
    setEndsAt(now + mins * 60_000);
  };

  const aboutWhat = (from: Choice) => (from.topic.trim() || from.picked.length ? material.titleFor('exam', from) : subjectName);

  /** Writes an exam and starts its clock. Resolves to whether it worked. */
  const create = async (from: Choice, name: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const called = name.trim() || aboutWhat(from);
    const focus = from.topic.trim().slice(0, 500) || undefined;
    try {
      if (onAccount) {
        const docIds = (await material.documentIds(from.picked)) ?? [];
        const created = await apiFetch<SavedQuiz>('/quiz/quizzes', json('POST', {
          subject_id: subjectId,
          text: notesPayload(await material.textFor(from.picked)).slice(0, 60_000),
          focus,
          count: questionCount,
          title: `Mock exam: ${called}`.slice(0, 120),
          source_document_ids: docIds,
        }));
        setSavedQuiz(created);
        setLocalQuestions([]);
        setLengths(all => ({ ...all, [created.id]: minutes }));
        refreshHistory();
        startClock(minutes, called);
      } else {
        const { questions: generated } = await apiFetch<{
          questions: { question: string; options: string[]; correct_index: number; explanation: string; topic: string }[];
        }>('/quiz/generate', json('POST', {
          text: notesPayload(await material.textFor(from.picked)).slice(0, 60_000),
          focus,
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
          return false;
        }
        setSavedQuiz(null);
        setLocalQuestions(made);
        startClock(minutes, called);
      }
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't make the exam.", 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Exams made before their length was kept get a minute a question. */
  const minutesFor = (exam: { id: string; question_count: number }) => lengths[exam.id] ?? exam.question_count;

  const openSaved = async (exam: QuizSummary) => {
    if (opening) return;
    setOpening(exam.id);
    try {
      const quiz = await apiFetch<SavedQuiz>(`/quiz/quizzes/${encodeURIComponent(exam.id)}`);
      setSavedQuiz(quiz);
      setLocalQuestions([]);
      startClock(minutesFor(exam), exam.title);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't open that exam.", 'error');
    } finally {
      setOpening(null);
    }
  };

  const openLocal = (exam: LocalMockAttempt) => {
    if (!exam.questions?.length) return;
    setSavedQuiz(null);
    setLocalQuestions(exam.questions);
    startClock(exam.minutes, exam.title);
  };

  /** Adaptive exams are scored question by question, so only their result is kept. */
  const keepAdaptive = (title: string, score: number, total: number) => keep({ title, score, total, minutes: 0, adaptive: true });

  const deleteSaved = async (quizId: string) => {
    try {
      await apiFetch<void>(`/quiz/quizzes/${encodeURIComponent(quizId)}`, json('DELETE'));
      setAccountHistory(list => list.filter(item => item.id !== quizId));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't delete that exam.", 'error');
    }
  };

  const keep = (attempt: Omit<LocalMockAttempt, 'id' | 'date' | 'at'>) => {
    const now = new Date();
    setLocalHistory(all => [{
      ...attempt, id: crypto.randomUUID(), at: now.toISOString(), date: now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    }, ...all].slice(0, 20));
  };

  const deleteLocalHistory = (attemptId: string) => {
    setLocalHistory(list => list.filter(item => item.id !== attemptId));
  };

  const finish = async () => {
    if (submitting) return;
    if (endsAt !== null) {
      elapsed.current = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 1000)) : undefined;
      setEndsAt(null);
      logStudyDay();
    }

    if (onAccount && savedQuiz) {
      setSubmitting(true);
      try {
        const result = await apiFetch<AttemptResult>(
          `/quiz/quizzes/${encodeURIComponent(savedQuiz.id)}/attempts`,
          json('POST', {
            answers: savedQuiz.questions.map(q => ({ question_id: q.id, chosen_index: answers[q.id] ?? null })),
            time_taken_s: elapsed.current,
            source: 'exam',
          }),
        );
        setSavedResult(result);
        setUnsent(false);
        weak.refresh();
        refreshHistory();
      } catch (error) {
        setUnsent(true);
        notify(error instanceof Error ? error.message : "Couldn't submit your mock exam.", 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const score = localQuestions.filter(q => answers[q.id] === q.correctIndex).length;
    setLocalResult({ questions: localQuestions, answers, score });
    localQuestions.filter(q => answers[q.id] !== q.correctIndex).forEach(q => addMissed(weak, q, 'exam', false));
    keep({ ...sitting.current, score, total: localQuestions.length, questions: localQuestions });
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
    opening,
    submitting,
    unsent,
    discard: () => setUnsent(false),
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
    aboutWhat,
    create,
    minutesFor,
    openSaved,
    openLocal,
    keepAdaptive,
    deleteSaved,
    deleteLocalHistory,
    answer: (questionId: string, option: number) => setAnswers(all => ({ ...all, [questionId]: option })),
    finish,
    leave: () => { setEndsAt(null); setStartedAt(null); },
    retryCurrent: () => {
      if (roomQuestions.length) startClock(sitting.current.minutes, sitting.current.title);
    },
    clearResult: () => { setSavedResult(null); setLocalResult(null); },
  };
};

export type MockExam = ReturnType<typeof useMockExam>;
