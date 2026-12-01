import { useCallback, useEffect, useRef, useState } from 'react';
import { KanbanTask } from '../types';
import * as workspace from '../services/workspaceService';
import { STORE_EVENT } from '../services/studyStore';

const POLL_MS = 4000;

/**
 * The planner of an account subject, shared with everyone in its groups. (Its board is a canvas;
 * see useCanvasDoc.) Exposes the same "whole list" setter the Kanban component uses, and
 * turns each change into the matching API call. Refreshes every few seconds so classmates'
 * edits show up (Supabase Realtime can replace the polling later).
 */
export const useSharedBoard = (subjectId: string, enabled: boolean) => {
  const [tasks, setTasksState] = useState<KanbanTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const editing = useRef(0); // skip polling while a local change is in flight

  const refresh = useCallback(async () => {
    if (!enabled || editing.current > 0) return;
    try {
      setTasksState(await workspace.listTasks(subjectId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the shared planner.');
    }
  }, [enabled, subjectId]);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    // Nova adds tasks and notes through the API, then signals here.
    const onStore = (event: Event) => {
      if ((event as CustomEvent<{ subjectId: string }>).detail.subjectId === subjectId) refresh();
    };
    window.addEventListener(STORE_EVENT, onStore);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(STORE_EVENT, onStore);
    };
  }, [enabled, refresh, subjectId]);

  const track = async (work: () => Promise<unknown>) => {
    editing.current += 1;
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That change could not be saved.');
    } finally {
      editing.current -= 1;
    }
  };

  const setTasks = useCallback((next: KanbanTask[]) => {
    const before = tasksRef.current;
    setTasksState(next);
    track(async () => {
      const known = new Map<string, KanbanTask>(before.map(t => [t.id, t]));
      for (const task of next) {
        const old = known.get(task.id);
        if (!old) await workspace.createTask(subjectId, task.title, task.status);
        else if (old.status !== task.status || old.title !== task.title) {
          await workspace.updateTask(task.id, { status: task.status, title: task.title });
        }
      }
      const kept = new Set(next.map(t => t.id));
      for (const task of before) if (!kept.has(task.id)) await workspace.deleteTask(task.id);
    }).then(refresh);
  }, [subjectId, refresh]);

  return { tasks, setTasks, error };
};
