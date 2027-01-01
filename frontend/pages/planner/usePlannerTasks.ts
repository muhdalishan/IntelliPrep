import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { notify } from '../../components/Feedback';
import { SUBJECTS_CHANGED, useAllSubjects } from '../../hooks/useAllSubjects';
import { useSubjectProgress } from '../../hooks/useSubjectProgress';
import { addTask as addLocalTask, loadItems, saveItems, STORE_EVENT } from '../../services/studyStore';
import { createTask, deleteTask, isAccountSubjectId, lastAllTasks, listAllTasks, normalizeTaskStatus, updateTask } from '../../services/workspaceService';
import { KanbanTask } from '../../types';

export type PlannerTask = KanbanTask & { subjectId: string; taskId: string };
export type NewTask = Required<Pick<PlannerTask, 'subjectId' | 'title' | 'status' | 'tags'>>;

// Ids are only unique within a subject kept in this browser, so the board's ids carry the subject.
const keyOf = (subjectId: string, taskId: string) => `${subjectId}::${taskId}`;
const fromAccount = (tasks: Awaited<ReturnType<typeof listAllTasks>>): PlannerTask[] => tasks.map(t => ({ ...t, id: keyOf(t.subjectId, t.id), taskId: t.id }));
const reasonOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
const PATIENCE = 10_000;

/** Every subject's tasks, from the account and from subjects kept in this browser. */
export const usePlannerTasks = () => {
  const { subjects } = useAllSubjects();
  const { ready: subjectsAnswered } = useSubjectProgress();
  const [all, setAll] = useState<PlannerTask[]>(() => fromAccount(lastAllTasks() ?? []));
  const tasks = useMemo(() => { const known = new Set(subjects.map(s => s.id)); return all.filter(t => known.has(t.subjectId)); }, [all, subjects]);
  const [loaded, setLoaded] = useState(() => lastAllTasks() !== undefined);
  const [failed, setFailed] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const local = subjects.filter(s => !isAccountSubjectId(s.id)).flatMap(s =>
      loadItems('tasks', s.id).map(t => ({ ...t, status: normalizeTaskStatus(t.status), subjectId: s.id, taskId: t.id, id: keyOf(s.id, t.id) })));
    let remote: PlannerTask[] | null = null;
    try {
      remote = fromAccount(await listAllTasks());
    } catch { /* offline: tasks kept in this browser still show */ }
    if (turn !== latest.current) return;
    setFailed(!remote);
    setAll(now => [...(remote ?? now.filter(t => isAccountSubjectId(t.subjectId))), ...local]);
    setLoaded(true);
  }, [subjects]);

  useEffect(() => {
    load();
    window.addEventListener(STORE_EVENT, load);
    window.addEventListener('focus', load);
    return () => { window.removeEventListener(STORE_EVENT, load); window.removeEventListener('focus', load); };
  }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaitedLong(true), PATIENCE);
    return () => window.clearTimeout(timer);
  }, []);

  /** Shows the change at once and saves it behind; if that fails, the task goes back. Resolves to whether it was saved. */
  const save = async (shown: (now: PlannerTask[]) => PlannerTask[], work: () => Promise<unknown> | void, problem: string) => {
    latest.current++; // an answer asked for before this would undo it on screen
    setAll(shown);
    let saved = true;
    try { await work(); } catch (error) { saved = false; notify(reasonOf(error, problem), 'error'); }
    await load();
    return saved;
  };
  const inBrowser = (subjectId: string, next: (tasks: KanbanTask[]) => KanbanTask[]) => saveItems('tasks', subjectId, next(loadItems('tasks', subjectId)), true);

  const change = (task: PlannerTask, changes: Partial<Pick<KanbanTask, 'title' | 'status' | 'tags'>>) => {
    // Only what is different is sent, so moving a task never touches its tags.
    const different = Object.fromEntries(Object.entries(changes).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(task[key as keyof typeof changes] ?? (key === 'tags' ? [] : undefined))));
    if (!Object.keys(different).length) return Promise.resolve(true);
    return save(now => now.map(t => (t.id === task.id ? { ...t, ...different } : t)), () => (isAccountSubjectId(task.subjectId)
      ? updateTask(task.taskId, different)
      : inBrowser(task.subjectId, tasks => tasks.map(t => (t.id === task.taskId ? { ...t, ...different } : t)))), "Couldn't save that change");
  };

  const remove = (task: PlannerTask) => save(now => now.filter(t => t.id !== task.id), () => (isAccountSubjectId(task.subjectId)
    ? deleteTask(task.taskId)
    : inBrowser(task.subjectId, tasks => tasks.filter(t => t.id !== task.taskId))), "Couldn't delete the task");

  /** Resolves to whether the task was added. */
  const add = ({ subjectId, title, status, tags }: NewTask) => save(now => now, async () => {
    if (isAccountSubjectId(subjectId)) await createTask(subjectId, title, status, tags);
    else addLocalTask(subjectId, title, { status, tags });
  }, "Couldn't add the task");

  const retry = () => { window.dispatchEvent(new Event(SUBJECTS_CHANGED)); load(); };

  // "No subjects" is only true once the server has said so.
  const waiting = !loaded || (!subjects.length && !failed && !subjectsAnswered && !waitedLong);
  return { subjects, tasks, waiting, failed: failed || (!subjects.length && !subjectsAnswered), add, change, remove, retry };
};
