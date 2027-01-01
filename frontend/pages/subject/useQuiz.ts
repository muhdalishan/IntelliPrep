import { useState } from 'react';
import { notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { useWeakTopics } from '../../hooks/useWeakTopics';
import { generateQuiz, notesPayload } from '../../services/aiService';
import { logStudyDay } from '../../services/studyStore';
import { createQuiz, getQuiz, isMockExam, listQuizzes, SavedQuiz, savedAt } from '../../services/studyService';
import { QuizQuestion } from '../../types';
import { Choice, Material } from './useMaterial';

export type Weak = ReturnType<typeof useWeakTopics>;
export interface LocalResult { id: string; doc: string[]; score: number; total: number; date: string; questions?: QuizQuestion[]; title?: string }

/** Adds a question the student missed to the weak topics, once. */
export const addMissed = (weak: Weak, q: QuizQuestion, origin: 'quiz' | 'exam', onAccount: boolean) => {
  if (weak.topics.some(w => w.name.includes(q.question))) return;
  weak.add(onAccount && q.topic ? q.topic : q.question, origin, `The answer is “${q.options[q.correctIndex]}”`);
};

/**
 * The quiz on screen. Account subjects save quizzes and score them on the server (`saved`); others
 * run here (`questions`). The timed exam uses `questions` too.
 */
export const useQuiz = (subjectId: string, onAccount: boolean, material: Material, weak: Weak) => {
  const [busy, setBusy] = useState(false);
  const [adaptive, setAdaptive] = useState(false);
  const [adaptiveOn, setAdaptiveOn] = useState(false);

  const [saved, setSaved] = useState<SavedQuiz | null>(null);
  const [run, setRun] = useState(0);
  const [version, setVersion] = useState(0);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [active, setActive] = useState(false);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const [named, setNamed] = useState('');
  const [earlier, setEarlier] = usePersistentState<LocalResult[]>(`ip_quizzes_${subjectId}`, () => []);

  const score = answers.filter((chosen, i) => chosen === questions[i]?.correctIndex).length;

  const openSaved = (quiz: SavedQuiz) => { setAdaptiveOn(false); setSaved(quiz); setRun(r => r + 1); };

  const start = (list: QuizQuestion[]) => {
    setQuestions(list);
    setCurrent(0);
    setAnswers([]);
    setFinished(false);
    setActive(true);
  };

  /** New questions without opening the quiz, for the timed exam. */
  const write = async (from: Choice = material.choice): Promise<QuizQuestion[]> => {
    if (busy) return [];
    setBusy(true);
    let text: string;
    try { text = await material.textFor(from.picked); }
    catch (error) {
      notify(`Couldn't read your notes. ${error instanceof Error ? error.message : ''}`, 'error');
      setBusy(false);
      return [];
    }
    const made = await generateQuiz(text, from.topic.trim() || undefined, weak.topics.map(w => w.name));
    if (made.length) { setQuestions(made); setActive(false); }
    setBusy(false);
    return made;
  };

  /** Makes one quiz from everything in `from` and opens it. Resolves to whether it worked. */
  const make = async (from: Choice = material.choice, name = ''): Promise<boolean> => {
    // What the result is filed under.
    material.choose(from);
    const title = name.trim() || material.titleFor('quiz', from);
    setNamed(title);
    if (!onAccount) {
      const made = await write(from);
      if (made.length) start(made);
      return made.length > 0;
    }
    if (busy) return false;
    setBusy(true);
    try {
      openSaved(await createQuiz(subjectId, notesPayload(await material.textFor(from.picked)), from.topic.trim() || undefined, title, (await material.documentIds(from.picked)) ?? []));
      setVersion(v => v + 1);
      return true;
    } catch (error) {
      notify(`Couldn't make a quiz. ${error instanceof Error ? error.message : ''}`, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openLatest = async () => {
    if (!onAccount) {
      if (questions.length) start(questions);
      else notify('Make a quiz from your notes or a topic first', 'info');
      return;
    }
    try {
      const latest = (await listQuizzes(subjectId)).find(q => !isMockExam(q));
      if (latest) openSaved(await getQuiz(latest.id));
      else notify('No saved quizzes yet, make one first', 'info');
    } catch (error) {
      notify(`Couldn't open your quizzes. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  const answer = (chosen: number) => {
    if (answers[current] !== undefined) return;
    setAnswers(all => [...all, chosen]);
    if (chosen !== questions[current].correctIndex) addMissed(weak, questions[current], 'quiz', onAccount);
  };

  const next = () => {
    if (current < questions.length - 1) { setCurrent(c => c + 1); return; }
    setFinished(true);
    logStudyDay();
    setEarlier(all => [{ id: crypto.randomUUID(), doc: material.picked, score, total: questions.length, questions, title: named || material.titleFor('quiz'), date: savedAt(new Date().toISOString()) }, ...all]);
  };

  const removeLocal = (id: string) => setEarlier(all => all.filter(q => q.id !== id));

  return {
    busy, make, write, openLatest, version,
    adaptive, setAdaptive, adaptiveOn, setAdaptiveOn,
    saved, run, openSaved, closeSaved: () => setSaved(null), savedDone: () => { logStudyDay(); weak.refresh(); setVersion(v => v + 1); },
    questions, active, current, answers, score, finished, earlier, start, answer, next, close: () => setActive(false), removeLocal,
  };
};

export type Quiz = ReturnType<typeof useQuiz>;
