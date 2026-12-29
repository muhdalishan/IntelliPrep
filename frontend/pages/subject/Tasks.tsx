import React, { useState } from 'react';
import { KanbanBoard } from '../../components/WorkspaceTools';
import { Button, Input, TabBar } from '../../components/UIComponents';
import { Plan } from './usePlan';

type View = 'list' | 'board';

/** A list on phones and a board on wider screens, until the student chooses. */
const firstView = (): View => {
  try { const saved = localStorage.getItem('ip_plan_view'); if (saved === 'list' || saved === 'board') return saved; } catch { /* storage blocked */ }
  return window.matchMedia('(max-width: 767px)').matches ? 'list' : 'board';
};

export const Tasks: React.FC<{ plan: Plan; onAccount: boolean }> = ({ plan, onAccount }) => {
  const [view, setView] = useState(firstView);
  const [title, setTitle] = useState('');
  const { tasks, setTasks, error } = plan;
  const change = (next: View) => { setView(next); try { localStorage.setItem('ip_plan_view', next); } catch { /* storage blocked */ } };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setTasks([...tasks, { id: Date.now().toString(), title: title.trim(), status: 'todo' }]);
    setTitle('');
  };
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-4">
        <form onSubmit={add} className="flex min-w-0 flex-1 basis-80 gap-2">
          <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Add a task" aria-label="New task" maxLength={200} className="bg-panel" />
          <Button type="submit" disabled={!title.trim()}>Add</Button>
        </form>
        <TabBar size="sm" label="Planner view" value={view} onChange={change} items={[{ id: 'list', label: 'List' }, { id: 'board', label: 'Columns' }]} />
      </div>
      {(tasks.length > 0 || error) && (
        <p className="mb-4 text-muted">
          {tasks.filter(t => t.status === 'mastered').length} of {tasks.length} mastered{onAccount && (error ? <span className="text-danger">, {error}</span> : ', shared with your study groups')}
        </p>
      )}
      <KanbanBoard tasks={tasks} onUpdateTasks={setTasks} view={view} />
    </>
  );
};
