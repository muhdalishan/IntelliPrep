import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { notify } from '../../components/Feedback';
import { SUBJECTS_CHANGED, useAllSubjects } from '../../hooks/useAllSubjects';
import { useSubjectProgress } from '../../hooks/useSubjectProgress';
import { addTask as addLocalTask, loadItems, saveItems, STORE_EVENT } from '../../services/studyStore';
import { createTask, deleteTask, isAccountSubjectId, listAllTasks, updateTask } from '../../services/workspaceService';
import { KanbanTask } from '../../types';

export type PlannerTask = KanbanTask & { subjectId: string; taskId: string };

// Ids are only unique within a subject kept in this browser, so the board's ids carry the subject.
const keyOf = (subjectId: string, taskId: string) => `${subjectId}::${taskId}`;
const reasonOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
const PATIENCE = 10_000;

/** Every subject's tasks, from the account and from subjects kept in this browser. */
export const usePlannerTasks = () => {
  const { subjects } = useAllSubjects();
  const { ready: subjectsAnswered } = useSubjectProgress();
  const [all, setAll] = useState<PlannerTask[]>([]);
  const tasks = useMemo(() => { const known = new Set(subjects.map(s => s.id)); return all.filter(t => known.has(t.subjectId)); }, [all, subjects]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const local = subjects.filter(s => !isAccountSubjectId(s.id)).flatMap(s =>
      loadItems('tasks', s.id).map(t => ({ ...t, subjectId: s.id, taskId: t.id, id: keyOf(s.id, t.id) })));
    let remote: PlannerTask[] | null = null;
    try {
      remote = (await listAllTasks()).map(t => ({ ...t, id: keyOf(t.subjectId, t.id), taskId: t.id }));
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

  /** The board hands back the whole list it was given; the difference is what to save. */
  const update = async (shown: PlannerTask[], next: KanbanTask[]) => {
    latest.current++;
    const before = new Map(shown.map(t => [t.id, t]));
    const nextIds = new Set(next.map(t => t.id));
    const updated = next.map(t => ({ ...before.get(t.id)!, title: t.title, status: t.status }));
    const outside = all.filter(t => !before.has(t.id));
    setAll([...outside, ...updated]);

    const localChanged = new Set<string>();
    try {
      for (const task of updated) {
        const old = before.get(task.id);
        if (!old || (old.status === task.status && old.title === task.title)) continue;
        if (isAccountSubjectId(task.subjectId)) await updateTask(task.taskId, { status: task.status, title: task.title });
        else localChanged.add(task.subjectId);
      }
      for (const old of before.values()) {
        if (nextIds.has(old.id)) continue;
        if (isAccountSubjectId(old.subjectId)) await deleteTask(old.taskId);
        else localChanged.add(old.subjectId);
      }
    } catch (error) {
      notify(reasonOf(error, "Couldn't save that change"), 'error');
      load();
    }
    for (const subjectId of localChanged) {
      const kept = [...outside, ...updated].filter(t => t.subjectId === subjectId).map(({ taskId, title, status }) => ({ id: taskId, title, status }));
      saveItems('tasks', subjectId, kept, true);
    }
  };

  /** Resolves to whether the task was added. */
  const add = async (subjectId: string, title: string) => {
    try {
      if (isAccountSubjectId(subjectId)) await createTask(subjectId, title);
      else addLocalTask(subjectId, title);
      await load();
      return true;
    } catch (error) {
      notify(reasonOf(error, "Couldn't add the task"), 'error');
      return false;
    }
  };

  const retry = () => { window.dispatchEvent(new Event(SUBJECTS_CHANGED)); load(); };

  // "No subjects" is only true once the server has said so.
  const waiting = !loaded || (!subjects.length && !failed && !subjectsAnswered && !waitedLong);
  return { subjects, tasks, waiting, failed: failed || (!subjects.length && !subjectsAnswered), add, update, retry };
};
