import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Columns, ListTodo, Plus } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Button, cn } from '../components/UIComponents';
import { notify } from '../components/Feedback';
import { KanbanBoard } from '../components/WorkspaceTools';
import { BoardsHub } from '../components/canvas/BoardsHub';
import { useAllSubjects } from '../hooks/useAllSubjects';
import { KanbanTask } from '../types';
import { addTask as addLocalTask, loadItems, saveItems, STORE_EVENT } from '../services/studyStore';
import { createTask, deleteTask, isAccountSubjectId, listAllTasks, updateTask } from '../services/workspaceService';

// Everything you plan, across all subjects: one kanban with every subject's tasks (each tagged with
// its subject, and filterable), and boards: your own board for all subjects, or any subject's.

type Tab = 'tasks' | 'board';
type PlannerTask = KanbanTask & { subjectId: string; taskId: string };

const SEP = '::';
const read = (key: string, fallback: string) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

const dotClass = (color?: string) => (color && color.startsWith('bg-') ? color : 'bg-primary-500');

export const Planner: React.FC = () => {
  const subjects = useAllSubjects();
  const [tab, setTab] = useState<Tab>(() => (read('ip_planner_tab', 'tasks') === 'board' ? 'board' : 'tasks'));
  const [view, setView] = useState<'list' | 'board'>(() => (read('ip_plan_view', window.innerWidth < 768 ? 'list' : 'board') === 'list' ? 'list' : 'board'));
  const [filter, setFilter] = useState<string>('all');
  const [board, setBoard] = useState<string>(() => read('ip_planner_board', 'mine'));
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');

  const byId = useMemo(() => new Map(subjects.map(s => [s.id, s])), [subjects]);

  const load = useCallback(async () => {
    const local = subjects.filter(s => !isAccountSubjectId(s.id)).flatMap(s =>
      loadItems('tasks', s.id).map(t => ({ ...t, subjectId: s.id, taskId: t.id, id: `${s.id}${SEP}${t.id}` })));
    let remote: PlannerTask[] = [];
    try {
      const known = new Set(subjects.map(s => s.id));
      remote = (await listAllTasks())
        .filter(t => known.has(t.subjectId))
        .map(t => ({ id: `${t.subjectId}${SEP}${t.id}`, taskId: t.id, subjectId: t.subjectId, title: t.title, status: t.status }));
    } catch {
      // Offline: browser-only subjects still show.
    }
    setTasks([...remote, ...local]);
    setLoading(false);
  }, [subjects]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onStore = () => load();
    window.addEventListener(STORE_EVENT, onStore);
    window.addEventListener('focus', onStore);
    return () => { window.removeEventListener(STORE_EVENT, onStore); window.removeEventListener('focus', onStore); };
  }, [load]);

  useEffect(() => {
    if (!target && subjects.length) setTarget(filter !== 'all' ? filter : subjects[0].id);
  }, [subjects, target, filter]);

  const shown = filter === 'all' ? tasks : tasks.filter(t => t.subjectId === filter);

  // The kanban hands back the whole (filtered) list; turn the difference into saves.
  const onUpdate = async (next: KanbanTask[]) => {
    const before = new Map<string, PlannerTask>(shown.map(t => [t.id, t]));
    const nextIds = new Set(next.map(t => t.id));
    const updated = next.map(t => ({ ...before.get(t.id)!, title: t.title, status: t.status }));
    const outside = tasks.filter(t => !before.has(t.id));
    setTasks([...outside, ...updated]);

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
      notify(error instanceof Error ? error.message : "Couldn't save that change.", 'error');
      load();
    }
    for (const subjectId of localChanged) {
      const kept = [...outside, ...updated].filter(t => t.subjectId === subjectId).map(({ taskId, title: t, status }) => ({ id: taskId, title: t, status }));
      saveItems('tasks', subjectId, kept, true);
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = title.trim();
    const subjectId = target || subjects[0]?.id;
    if (!text || !subjectId) return;
    setTitle('');
    try {
      if (isAccountSubjectId(subjectId)) await createTask(subjectId, text);
      else addLocalTask(subjectId, text);
      await load();
    } catch (error) {
      setTitle(text);
      notify(error instanceof Error ? error.message : "Couldn't add the task.", 'error');
    }
  };

  const chooseTab = (next: Tab) => { setTab(next); remember('ip_planner_tab', next); };
  const chooseBoard = (next: string) => { setBoard(next); remember('ip_planner_board', next); };
  const boardSubject = board !== 'mine' ? byId.get(board) : undefined;
  const activeBoard = boardSubject ? board : 'mine';

  const tag = (task: KanbanTask) => {
    const subject = byId.get((task as PlannerTask).subjectId);
    if (!subject || filter !== 'all') return null;
    return (
      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass(subject.color))} />
        <span className="truncate">{subject.name}</span>
      </span>
    );
  };

  return (
    <AppShell title="Planner" bodyClassName="flex flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-medium text-gray-900 dark:text-white">Planner</h1>
            <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">Tasks and boards for all your subjects in one place.</p>
          </div>
          <div className="flex rounded-lg border border-gray-200 p-0.5 dark:border-white/[.08]" role="tablist" aria-label="Planner section">
            {(['tasks', 'board'] as Tab[]).map(option => (
              <button
                key={option}
                role="tab"
                aria-selected={tab === option}
                onClick={() => chooseTab(option)}
                className={cn('h-8 rounded-md px-4 text-[13px] font-medium transition-colors',
                  tab === option ? 'bg-gray-100 text-gray-900 dark:bg-white/[.08] dark:text-white' : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200')}
              >
                {option === 'tasks' ? 'Tasks' : 'Boards'}
              </button>
            ))}
          </div>
        </div>

        {subjects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center dark:border-white/[.08]">
            <p className="text-sm text-gray-700 dark:text-gray-200">Add a subject first; its tasks and board show up here.</p>
            <Link to="/dashboard" className="mt-3 inline-block text-[13px] font-medium text-primary-600 hover:underline dark:text-primary-400">Go to the dashboard</Link>
          </div>
        ) : tab === 'tasks' ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Filter by subject">
                {[{ id: 'all', name: 'All subjects', color: '' }, ...subjects].map(s => {
                  const count = s.id === 'all' ? tasks.length : tasks.filter(t => t.subjectId === s.id).length;
                  return (
                    <button
                      key={s.id}
                      role="tab"
                      aria-selected={filter === s.id}
                      onClick={() => { setFilter(s.id); if (s.id !== 'all') setTarget(s.id); }}
                      className={cn('flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                        filter === s.id
                          ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                          : 'border-gray-200 text-gray-600 hover:border-gray-300 hover:text-gray-900 dark:border-white/[.08] dark:text-gray-300 dark:hover:text-white')}
                    >
                      {s.id !== 'all' && <span className={cn('h-1.5 w-1.5 rounded-full', dotClass(s.color))} />}
                      {s.name}
                      <span className="font-mono opacity-60">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex rounded-lg border border-gray-200 p-0.5 dark:border-white/[.08]" role="tablist" aria-label="Planner view">
                {(['list', 'board'] as const).map(v => (
                  <button
                    key={v}
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => { setView(v); remember('ip_plan_view', v); }}
                    className={cn('flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium capitalize transition-colors',
                      view === v ? 'bg-gray-100 text-gray-900 dark:bg-white/[.08] dark:text-white' : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200')}
                  >
                    {v === 'list' ? <ListTodo className="h-3.5 w-3.5" /> : <Columns className="h-3.5 w-3.5" />} {v}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Add a task, e.g. Revise AVL rotations"
                aria-label="New task"
                maxLength={200}
                className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 text-[14px] text-gray-900 outline-none placeholder:text-gray-400 focus:border-primary-500/70 dark:border-white/[.08] dark:bg-white/[.02] dark:text-gray-100"
              />
              <label className="sr-only" htmlFor="planner-subject">Subject</label>
              <select
                id="planner-subject"
                value={target}
                onChange={e => setTarget(e.target.value)}
                className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-[13px] text-gray-800 outline-none focus:border-primary-500/70 dark:border-white/[.08] dark:bg-gray-900 dark:text-gray-100 sm:max-w-[14rem]"
              >
                {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Button type="submit" icon={Plus} className="h-10 rounded-xl" disabled={!title.trim()}>Add</Button>
            </form>

            <div className="min-h-[420px] flex-1">
              {loading ? (
                <p className="py-10 text-center text-[13px] text-gray-400">Loading your tasks…</p>
              ) : (
                <KanbanBoard tasks={shown} onUpdateTasks={onUpdate} view={view} renderTag={tag} />
              )}
            </div>
          </>
        ) : (
          <div className="flex min-h-[600px] flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="planner-board" className="text-[13px] text-gray-500 dark:text-gray-400">Boards for</label>
              <select
                id="planner-board"
                value={activeBoard}
                onChange={e => chooseBoard(e.target.value)}
                className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-[13px] font-medium text-gray-800 outline-none focus:border-primary-500/70 dark:border-white/[.08] dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="mine">Me · all subjects</option>
                {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <p className="text-[12px] text-gray-500 dark:text-gray-400">
                {boardSubject
                  ? (isAccountSubjectId(board) ? 'This subject’s boards, shared with its study groups.' : 'This subject’s boards, kept in this browser.')
                  : 'Your own boards for everything. Only you can see them.'}
              </p>
            </div>
            <BoardsHub
              key={activeBoard}
              scope={{ subjectId: boardSubject ? board : null, remote: boardSubject ? isAccountSubjectId(board) : true }}
              sharedNote={boardSubject ? (isAccountSubjectId(board) ? 'Shared' : 'In this browser') : 'Only you'}
              ownsSubject={boardSubject ? boardSubject.owned !== false : true}
              className="min-h-[600px] flex-1"
            />
          </div>
        )}
      </div>
    </AppShell>
  );
};
