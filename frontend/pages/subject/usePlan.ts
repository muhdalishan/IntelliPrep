import { useEffect, useState } from 'react';
import { useSharedBoard } from '../../hooks/useSharedBoard';
import { loadItems, saveItems, STORE_EVENT } from '../../services/studyStore';
import { KanbanTask } from '../../types';

/** The subject's tasks: shared with its study groups for account subjects, else kept in this browser. */
export const usePlan = (subjectId: string, onAccount: boolean) => {
  const [local, setLocal] = useState<KanbanTask[]>(() => loadItems('tasks', subjectId));
  const shared = useSharedBoard(subjectId, onAccount);

  useEffect(() => { saveItems('tasks', subjectId, local); }, [subjectId, local]);

  // Nova can add a task while the subject is open.
  useEffect(() => {
    const reload = (event: Event) => {
      const { kind, subjectId: changed } = (event as CustomEvent<{ kind: string; subjectId: string }>).detail;
      if (changed === subjectId && kind === 'tasks') setLocal(loadItems('tasks', subjectId));
    };
    window.addEventListener(STORE_EVENT, reload);
    return () => window.removeEventListener(STORE_EVENT, reload);
  }, [subjectId]);

  return onAccount ? shared : { tasks: local, setTasks: setLocal, error: null };
};

export type Plan = ReturnType<typeof usePlan>;
