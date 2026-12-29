import React, { useMemo, useState } from 'react';
import { Button, Card, EmptyState, Input, Select, TabBar } from '../../components/UIComponents';
import { KanbanBoard } from '../../components/WorkspaceTools';
import { useOwlSays } from '../../hooks/useOwlSays';
import { useSubjectProgress } from '../../hooks/useSubjectProgress';
import { KanbanTask } from '../../types';
import { PlannerTask, usePlannerTasks } from './usePlannerTasks';
import { count, inDays } from './words';

export const TaskPlan: React.FC<{ plan: ReturnType<typeof usePlannerTasks>; view: 'list' | 'board' }> = ({ plan, view }) => {
  const { subjects, tasks, failed, add, update, retry } = plan;
  const { byId: progress } = useSubjectProgress();
  const [picked, setFilter] = useState('all');
  const [title, setTitle] = useState('');
  const [chosenTarget, setTarget] = useState('');
  const names = useMemo(() => new Map(subjects.map(s => [s.id, s.name])), [subjects]);
  const filter = names.has(picked) ? picked : 'all';
  const target = names.has(chosenTarget) ? chosenTarget : subjects[0].id;
  const shown = filter === 'all' ? tasks : tasks.filter(t => t.subjectId === filter);

  const choose = (id: string) => { setFilter(id); if (id !== 'all') setTarget(id); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = title.trim();
    if (!text) return;
    setTitle('');
    if (!await add(target, text)) { setTitle(text); return; }
    if (filter !== 'all' && filter !== target) setFilter('all'); // or the new task would be hidden
  };

  const soonest = subjects
    .map(s => ({ ...s, days: progress[s.id]?.daysLeft ?? -1, left: tasks.filter(t => t.subjectId === s.id && t.status !== 'mastered').length }))
    .filter(s => s.days >= 0 && s.left > 0)
    .sort((a, b) => a.days - b.days)[0];
  useOwlSays(soonest && subjects.length > 1 && filter === 'all' ? {
    pose: 'pointing',
    text: `${soonest.name} is ${inDays(soonest.days)}, with ${count(soonest.left, 'task')} to go`,
    action: { label: 'Show them', run: () => choose(soonest.id) },
  } : null);

  const tag = (task: KanbanTask) => {
    if (filter !== 'all') return null;
    const { subjectId } = task as PlannerTask;
    const days = progress[subjectId]?.daysLeft ?? -1;
    return <span className="mb-0.5 flex text-[15px] text-muted"><span className="truncate">{names.get(subjectId)}</span>{days >= 0 && <span className="shrink-0">, {inDays(days)}</span>}</span>;
  };

  const tabs = [
    { id: 'all', label: 'All subjects', count: tasks.length },
    ...subjects.map(s => ({ id: s.id, label: <span className="max-w-[14em] truncate">{s.name}</span>, count: tasks.filter(t => t.subjectId === s.id).length })),
  ];

  return (
    <>
      <form onSubmit={submit} className="mb-5 flex flex-wrap gap-2">
        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Add a task" aria-label="New task" maxLength={200} className="flex-1 basis-full bg-panel sm:basis-60" />
        <Select value={target} onChange={e => setTarget(e.target.value)} aria-label="Subject" className="flex-1 sm:w-60 sm:flex-none [&>select]:bg-panel">
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Button type="submit" disabled={!title.trim()}>Add</Button>
      </form>
      <TabBar size="sm" label="Filter by subject" className="mb-5" value={filter} onChange={choose} items={tabs} />
      {failed && tasks.length > 0 && (
        <div role="alert" className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2"><p className="text-danger">Couldn't get the latest tasks</p><Button size="sm" variant="secondary" onClick={retry}>Try again</Button></div>
      )}
      {shown.length > 0 ? <KanbanBoard tasks={shown} onUpdateTasks={next => update(shown, next)} view={view} renderTag={tag} />
        : failed ? <Card><EmptyState pose="oops" title="Couldn't load your tasks" note="Check your connection, then try again" action={<Button onClick={retry}>Try again</Button>} /></Card>
          : <Card><EmptyState title={filter === 'all' ? 'No tasks yet' : `No tasks for ${names.get(filter)}`} note="Add what you need to study, then move it along as you learn it" /></Card>}
    </>
  );
};
