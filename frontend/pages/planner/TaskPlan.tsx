import React, { useState } from 'react';
import { Columns3, List, Plus } from 'lucide-react';
import { Button, Card, cn, EmptyState, SEGMENT, Select } from '../../components/UIComponents';
import { Status } from './stages';
import { TaskBoard, TaskList } from './TaskBoard';
import { TaskForm } from './TaskForm';
import { sameTag, tagsIn } from './tags';
import { PlannerTask, usePlannerTasks } from './usePlannerTasks';
import { read, remember } from './words';

type View = 'board' | 'list';
const VIEWS = [{ id: 'board' as const, label: 'Board', icon: Columns3 }, { id: 'list' as const, label: 'List', icon: List }];

/** Every task, as a board unless the student picks the list. */
export const TaskPlan: React.FC<{
  plan: ReturnType<typeof usePlannerTasks>;
  /** The subject showing, or undefined for all of them. */
  subjectId?: string;
  /** The control that picks it. */
  subjectPicker: React.ReactNode;
  onSubjectChange: (id: string) => void;
}> = ({ plan, subjectId, subjectPicker, onSubjectChange }) => {
  const { subjects, tasks, failed, add, change, remove, retry } = plan;
  const [view, setView] = useState<View>(() => (read('ip_task_view', 'board') === 'list' ? 'list' : 'board'));
  const [tag, setTag] = useState('');
  const [form, setForm] = useState<{ task?: PlannerTask; status?: Status } | null>(null);
  const used = tagsIn(tasks);
  const onlyTag = used.find(t => sameTag(t.name, tag))?.name;
  const shown = tasks.filter(t => (!subjectId || t.subjectId === subjectId) && (!onlyTag || t.tags?.some(x => sameTag(x.name, onlyTag))));
  const create = <Button icon={Plus} onClick={() => setForm({})}>Create task</Button>;

  const save: React.ComponentProps<typeof TaskForm>['onSave'] = async next => {
    if (form?.task) return change(form.task, { title: next.title, status: next.status, tags: next.tags });
    if (!await add(next)) return false;
    // Or the new task would be hidden.
    if (subjectId && subjectId !== next.subjectId) onSubjectChange('all');
    if (onlyTag && !next.tags.some(t => sameTag(t.name, onlyTag))) setTag('');
    return true;
  };
  const views = {
    tasks: shown,
    subjectOf: (task: PlannerTask) => (subjectId ? null : subjects.find(s => s.id === task.subjectId)?.name ?? null),
    onMove: (task: PlannerTask, status: Status) => { void change(task, { status }); },
    onOpen: (task: PlannerTask) => setForm({ task }),
    onDelete: (task: PlannerTask) => { void remove(task); },
    onAdd: (status: Status) => setForm({ status }),
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {subjectPicker}
        {used.length > 0 && (
          <Select value={onlyTag ?? ''} onChange={e => setTag(e.target.value)} aria-label="Show tasks with the tag" className="min-w-0 flex-1 sm:w-40 sm:flex-none">
            <option value="">All tags</option>
            {used.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
          </Select>
        )}
        <div className="flex items-center justify-between gap-2 max-sm:w-full sm:ml-auto">
          <div role="group" aria-label="Task view" className={SEGMENT.bar}>
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => { setView(id); remember('ip_task_view', id); }} className={cn(SEGMENT.item, view === id ? SEGMENT.on : SEGMENT.off)}>
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
          {create}
        </div>
      </div>
      {failed && tasks.length > 0 && (
        <div role="alert" className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2"><p className="text-danger">Couldn't get the latest tasks</p><Button size="sm" variant="secondary" onClick={retry}>Try again</Button></div>
      )}
      {failed && !tasks.length ? <Card><EmptyState pose="oops" title="Couldn't load your tasks" note="Check your connection, then try again" action={<Button onClick={retry}>Try again</Button>} /></Card>
        : view === 'board' ? <TaskBoard {...views} />
          : shown.length ? <TaskList {...views} />
            : <Card><EmptyState title="No tasks here yet" note="Create one, then move it along as you learn it" /></Card>}
      {form && <TaskForm subjects={subjects} used={used} task={form.task} status={form.status} subjectId={subjectId} onSave={save} onClose={() => setForm(null)} />}
    </>
  );
};
