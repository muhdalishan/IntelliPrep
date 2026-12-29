import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { KanbanTask } from '../types';
import { Card, cn, IconButton } from './UIComponents';

// The plan: the same tasks as a list (default on phones) or a board.

interface KanbanBoardProps {
  tasks: KanbanTask[];
  onUpdateTasks: (tasks: KanbanTask[]) => void;
  view?: 'list' | 'board';
  /** Something shown above each task's title, e.g. which subject it belongs to. */
  renderTag?: (task: KanbanTask) => React.ReactNode;
}

type Status = KanbanTask['status'];

// The count's circle follows the tubes everywhere else: hollow to start, orange for now, pale when done.
const STAGES: { id: Status; title: string; circle: string }[] = [
  { id: 'todo', title: 'To study', circle: 'shadow-[inset_0_0_0_3px_rgb(var(--hollow))]' },
  { id: 'learning', title: 'Learning', circle: 'bg-here text-on' },
  { id: 'practiced', title: 'Practised', circle: 'bg-mid text-on' },
  { id: 'mastered', title: 'Mastered', circle: 'bg-done text-on' },
];

interface TaskActions {
  move: (id: string, step: number) => void;
  remove: (id: string) => void;
}

const StageHead: React.FC<{ stage: typeof STAGES[number]; count: number; className?: string }> = ({ stage, count, className }) => (
  <h3 className={cn('flex h-14 items-center gap-3 rounded-full bg-tube p-1.5 pr-6 text-white', className)}>
    <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full tabular-nums', stage.circle)}>{count}</span>{stage.title}
  </h3>
);

const TaskButtons: React.FC<TaskActions & { task: KanbanTask; stage: number; className?: string }> = ({ task, stage, move, remove, className }) => (
  <div className={cn('flex shrink-0', className)}>
    {stage > 0 && <IconButton size="sm" icon={ChevronLeft} label={`Move to ${STAGES[stage - 1].title}`} onClick={() => move(task.id, -1)} />}
    {stage < STAGES.length - 1 && <IconButton size="sm" icon={ChevronRight} label={`Move to ${STAGES[stage + 1].title}`} onClick={() => move(task.id, 1)} />}
    <IconButton size="sm" icon={X} label={`Delete ${task.title}`} onClick={() => remove(task.id)} />
  </div>
);

export const KanbanBoard: React.FC<KanbanBoardProps> = ({ tasks, onUpdateTasks, view = 'board', renderTag }) => {
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<Status | null>(null);

  const setStatus = (id: string, status: Status) => onUpdateTasks(tasks.map(t => (t.id === id ? { ...t, status } : t)));
  const actions: TaskActions = {
    move: (id, step) => {
      const task = tasks.find(t => t.id === id);
      const next = task && STAGES[STAGES.findIndex(s => s.id === task.status) + step];
      if (next) setStatus(id, next.id);
    },
    remove: id => onUpdateTasks(tasks.filter(t => t.id !== id)),
  };
  const inStage = (id: Status) => tasks.filter(t => t.status === id);

  if (view === 'list') {
    return (
      <Card className="grid grid-cols-[minmax(0,1fr)] gap-9">
        {STAGES.map((stage, i) => {
          const items = inStage(stage.id);
          return (
            <section key={stage.id}>
              <StageHead stage={stage} count={items.length} className="mb-1 w-fit" />
              {items.length === 0 ? <p className="pt-3 text-muted">Nothing here</p> : (
                <ul>
                  {items.map(task => {
                    const done = task.status === 'mastered';
                    return (
                      <li key={task.id} className="flex flex-wrap items-center gap-x-2 border-t border-line py-2 first:border-0">
                        <button type="button" onClick={() => setStatus(task.id, done ? 'todo' : 'mastered')} aria-label={done ? `Mark ${task.title} as not done` : `Mark ${task.title} as mastered`}
                          className="group -ml-1 grid h-11 w-11 shrink-0 place-items-center rounded-full">
                          <span className={cn('grid h-8 w-8 place-items-center rounded-full transition-[background-color,box-shadow]', done ? 'bg-tube text-white' : 'shadow-[inset_0_0_0_3px_rgb(var(--hollow))] group-hover:bg-field')}>
                            {done && <Check className="h-[18px] w-[18px]" />}
                          </span>
                        </button>
                        <span className="min-w-0 flex-1 basis-32 py-1.5">
                          {renderTag?.(task)}
                          <span className={cn('block [overflow-wrap:anywhere]', done && 'text-muted line-through')}>{task.title}</span>
                        </span>
                        <TaskButtons task={task} stage={i} {...actions} className="-mr-2 ml-auto" />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </Card>
    );
  }

  return (
    <div className="no-scrollbar flex h-full snap-x snap-mandatory gap-4 overflow-x-auto pb-4 sm:snap-none xl:grid xl:grid-cols-4 xl:overflow-visible">
      {STAGES.map((stage, i) => {
        const items = inStage(stage.id);
        return (
          <section
            key={stage.id}
            aria-label={stage.title}
            onDragOver={e => { e.preventDefault(); setOver(stage.id); }}
            onDragLeave={() => setOver(now => (now === stage.id ? null : now))}
            onDrop={e => { e.preventDefault(); if (dragged) setStatus(dragged, stage.id); setDragged(null); setOver(null); }}
            className={cn('flex min-h-64 w-[min(19rem,80vw)] shrink-0 snap-start flex-col rounded-panel bg-panel p-2 transition-shadow xl:w-auto xl:min-w-0', over === stage.id && 'shadow-[inset_0_0_0_3px_rgb(var(--here))]')}
          >
            <StageHead stage={stage} count={items.length} />
            <ul className="mt-2 grid gap-2">
              {items.map(task => (
                <li
                  key={task.id}
                  draggable
                  onDragStart={e => { setDragged(task.id); e.dataTransfer.effectAllowed = 'move'; }}
                  onDragEnd={() => { setDragged(null); setOver(null); }}
                  className={cn('cursor-grab rounded-[24px] bg-field pb-1.5 pl-5 pr-2 pt-4 active:cursor-grabbing', dragged === task.id && 'opacity-50')}
                >
                  <div className="pr-3">{renderTag?.(task)}<p className="[overflow-wrap:anywhere]">{task.title}</p></div>
                  {/* Touch screens can't drag, so tasks also move with these arrows. */}
                  <TaskButtons task={task} stage={i} {...actions} className="mt-1 justify-end [&>button:hover]:bg-line" />
                </li>
              ))}
            </ul>
            {items.length === 0 && <p className="px-5 py-6 text-muted">Drop a task here</p>}
          </section>
        );
      })}
    </div>
  );
};
