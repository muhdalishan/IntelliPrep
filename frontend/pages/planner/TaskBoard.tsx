import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Disclosure } from '../../components/Disclosure';
import { RowMenu } from '../../components/RowMenu';
import { Card, cn, IconButton } from '../../components/UIComponents';
import { STAGES, Status } from './stages';
import { TagDot } from './TagPicker';
import { PlannerTask } from './usePlannerTasks';

// The same tasks as a board (the usual view) or a list.

interface Props {
  tasks: PlannerTask[];
  /** The subject's name under each task; null when only one subject is showing. */
  subjectOf: (task: PlannerTask) => string | null;
  onMove: (task: PlannerTask, status: Status) => void;
  onOpen: (task: PlannerTask) => void;
  onDelete: (task: PlannerTask) => void;
  onAdd: (status: Status) => void;
}

const StageHead: React.FC<{ title: string; count: number; children?: React.ReactNode }> = ({ title, count, children }) => (
  <div className="flex min-h-[var(--control-sm)] items-center justify-between gap-2">
    <h3>{title} <span className="ml-1 font-normal tabular-nums text-muted">{count}</span></h3>{children}
  </div>
);

const Details: React.FC<{ task: PlannerTask; subject: string | null }> = ({ task, subject }) => (
  <>
    {subject && <span className="mt-0.5 block text-[14px] leading-snug text-muted [overflow-wrap:anywhere]">{subject}</span>}
    {!!task.tags?.length && (
      <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[14px] leading-snug">
        {task.tags.map(tag => <span key={tag.name} className="inline-flex min-w-0 items-center gap-1.5"><TagDot color={tag.color} className="h-2 w-2" /><span className="truncate">{tag.name}</span></span>)}
      </span>
    )}
  </>
);

/** Touch screens and keyboards can't drag, so a task also moves from here. */
const TaskMenu: React.FC<{ task: PlannerTask } & Props> = ({ task, onMove, onOpen, onDelete }) => (
  <RowMenu label={`More for ${task.title}`} items={[
    { label: 'Edit', icon: Pencil, onSelect: () => onOpen(task) },
    ...STAGES.filter(s => s.id !== task.status).map(s => ({ label: `Move to ${s.title}`, onSelect: () => onMove(task, s.id) })),
    { label: 'Delete', icon: Trash2, danger: true, onSelect: () => onDelete(task) },
  ]} />
);

export const TaskList: React.FC<Props> = props => {
  const { tasks, subjectOf, onMove, onOpen } = props;
  const inStage = (id: Status) => tasks.filter(t => t.status === id);
  const rows = (id: Status) => (
    <ul>
      {inStage(id).map(task => {
        const done = task.status === 'mastered';
        return (
          <li key={task.id} className="flex items-start gap-3 border-t border-line py-2 first:border-0">
            <input type="checkbox" checked={done} onChange={() => onMove(task, done ? 'todo' : 'mastered')} aria-label={done ? `Mark ${task.title} as not done` : `Mark ${task.title} as mastered`} className="mt-3 h-[18px] w-[18px] shrink-0 cursor-pointer accent-ink" />
            <button type="button" aria-label={`Edit ${task.title}`} onClick={() => onOpen(task)} className="min-h-11 min-w-0 flex-1 rounded-item py-2 text-left">
              <span className={cn('block [overflow-wrap:anywhere]', done && 'text-muted line-through')}>{task.title}</span>
              <Details task={task} subject={subjectOf(task)} />
            </button>
            <TaskMenu task={task} {...props} />
          </li>
        );
      })}
    </ul>
  );
  const mastered = inStage('mastered').length;
  return (
    <Card className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {STAGES.filter(stage => stage.id !== 'mastered' && inStage(stage.id).length > 0).map(stage => (
        <section key={stage.id} aria-label={stage.title}><StageHead title={stage.title} count={inStage(stage.id).length} />{rows(stage.id)}</section>
      ))}
      {/* Finished work stays out of the way, unless it is all there is. */}
      {mastered > 0 && <Disclosure label={`Mastered (${mastered})`} defaultOpen={mastered === tasks.length} className="-my-3">{rows('mastered')}</Disclosure>}
    </Card>
  );
};

export const TaskBoard: React.FC<Props> = props => {
  const { tasks, subjectOf, onMove, onOpen, onAdd } = props;
  const [dragged, setDragged] = useState<PlannerTask | null>(null);
  const [over, setOver] = useState<Status | null>(null);
  return (
    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-4 sm:snap-none lg:mx-0 lg:scroll-px-0 lg:px-0 xl:grid xl:grid-cols-4 xl:overflow-visible">
      {STAGES.map(stage => {
        const items = tasks.filter(t => t.status === stage.id);
        return (
          <section
            key={stage.id}
            aria-label={stage.title}
            onDragOver={e => { if (!dragged) return; e.preventDefault(); setOver(stage.id); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
            onDrop={e => { e.preventDefault(); if (dragged && dragged.status !== stage.id) onMove(dragged, stage.id); setDragged(null); setOver(null); }}
            className={cn('flex min-h-72 w-[min(19rem,80vw)] shrink-0 snap-start flex-col rounded-panel bg-panel p-3 transition-shadow xl:w-auto xl:min-w-0', over === stage.id && 'shadow-[inset_0_0_0_2px_rgb(var(--here))]')}
          >
            <div className="mb-2 pl-2"><StageHead title={stage.title} count={items.length}>
              <IconButton icon={Plus} size="sm" label={`Create a task in ${stage.title}`} onClick={() => onAdd(stage.id)} />
            </StageHead></div>
            <ul className="grid gap-2">
              {items.map(task => (
                <li
                  key={task.id}
                  draggable
                  onDragStart={e => { setDragged(task); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.title); }}
                  onDragEnd={() => { setDragged(null); setOver(null); }}
                  className={cn('flex cursor-grab items-start gap-1 rounded-card bg-wash py-1 pl-1 pr-1 active:cursor-grabbing', dragged?.id === task.id && 'opacity-50')}
                >
                  {/* Not a <button>: some browsers won't drag a card by one. */}
                  <div role="button" tabIndex={0} aria-label={`Edit ${task.title}`} onClick={() => onOpen(task)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(task); } }}
                    className="min-w-0 flex-1 rounded-item px-2 py-2">
                    <p className="[overflow-wrap:anywhere]">{task.title}</p>
                    <Details task={task} subject={subjectOf(task)} />
                  </div>
                  <TaskMenu task={task} {...props} />
                </li>
              ))}
            </ul>
            {items.length === 0 && <p className="px-2 py-3 text-[15px] text-muted">Nothing here yet</p>}
          </section>
        );
      })}
    </div>
  );
};
