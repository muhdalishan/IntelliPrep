import { useEffect, useState } from 'react';
import { useSharedBoard } from '../../hooks/useSharedBoard';
import { loadItems, saveItems, STORE_EVENT } from '../../services/studyStore';
import { KanbanTask } from '../../types';

const normalizeLocalTasks = (tasks: KanbanTask[]): KanbanTask[] =>
  tasks.map(task => {
    const raw = task.status as string;
    if (raw === 'doing') return { ...task, status: 'learning' };
    if (raw === 'done') return { ...task, status: 'mastered' };
    if (raw === 'todo' || raw === 'learning' || raw === 'practiced' || raw === 'mastered') return task;
    return { ...task, status: 'todo' };
  });

/** The subject's tasks: shared with its study groups for account subjects, else kept in this browser. */
export const usePlan = (subjectId: string, onAccount: boolean) => {
  const [local, setLocal] = useState<KanbanTask[]>(() => normalizeLocalTasks(loadItems('tasks', subjectId)));
  const shared = useSharedBoard(subjectId, onAccount);

  useEffect(() => { saveItems('tasks', subjectId, local); }, [subjectId, local]);

  // Nova can add a task while the subject is open.
  useEffect(() => {
    const reload = (event: Event) => {
      const { kind, subjectId: changed } = (event as CustomEvent<{ kind: string; subjectId: string }>).detail;
      if (changed === subjectId && kind === 'tasks') setLocal(normalizeLocalTasks(loadItems('tasks', subjectId)));
    };
    window.addEventListener(STORE_EVENT, reload);
    return () => window.removeEventListener(STORE_EVENT, reload);
  }, [subjectId]);

  return onAccount ? shared : { tasks: local, setTasks: setLocal, error: null };
};

export type Plan = ReturnType<typeof usePlan>;
