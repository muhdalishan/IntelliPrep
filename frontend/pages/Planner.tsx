import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Button, Card, EmptyState, TabBar } from '../components/UIComponents';
import { RemindersPanel } from '../components/RemindersPanel';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { Boards } from './planner/Boards';
import { TaskPlan } from './planner/TaskPlan';
import { usePlannerTasks } from './planner/usePlannerTasks';
import { count, inDays, read, remember } from './planner/words';

// Everything the student plans, across all subjects: their tasks, reminders and boards.

type Tab = 'tasks' | 'reminders' | 'board';
const asTab = (text: string | null): Tab => (text === 'board' || text === 'reminders' ? text : 'tasks');
type View = 'list' | 'board';

/** A list on phones and a board on wider screens, until the student chooses. */
const firstView = (): View => (read('ip_plan_view', window.innerWidth < 768 ? 'list' : 'board') === 'list' ? 'list' : 'board');

const Placeholder: React.FC = () => (
  <div role="status" aria-label="Loading your tasks">
    <div className="mb-5 h-12 rounded-full bg-panel" />
    <div className="mb-5 h-11 w-3/5 rounded-full bg-tube" />
    <div className="grid gap-4 md:grid-cols-4">
      {[0, 1, 2, 3].map(i => <div key={i} className="h-64 rounded-panel bg-panel p-2"><div className="h-14 rounded-full bg-tube" /></div>)}
    </div>
  </div>
);

export const Planner: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const plan = usePlannerTasks();
  const { byId } = useSubjectProgress();
  const [tab, setTab] = useState<Tab>(() => asTab(params.get('tab') ?? read('ip_planner_tab', 'tasks')));
  const [view, setView] = useState(firstView);
  const chooseView = (next: View) => { setView(next); remember('ip_plan_view', next); };
  const choose = (next: Tab) => { setTab(next); remember('ip_planner_tab', next); };
  const { subjects, tasks, waiting, failed, retry } = plan;

  const papers = subjects.map(s => byId[s.id]?.daysLeft ?? -1).filter(days => days >= 0);
  const left = tasks.filter(t => t.status !== 'mastered').length;
  const note = waiting || !subjects.length ? undefined
    : [tasks.length > 0 && (left ? `${count(left, 'task')} to go` : 'Every task mastered'), papers.length > 0 && `next paper ${inDays(Math.min(...papers))}`].filter(Boolean).join(', ').replace(/^n/, 'N') || undefined;

  let body: React.ReactNode;
  if (waiting) body = <Placeholder />;
  else if (!subjects.length) body = (
    <Card>{failed
      ? <EmptyState pose="oops" title="Couldn't load your planner" note="Check your connection, then try again" action={<Button onClick={retry}>Try again</Button>} />
      : <EmptyState title="Start with a subject" note="Its tasks and boards show up here" action={<Button onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>} />}
    </Card>
  );
  else body = tab === 'tasks' ? <TaskPlan plan={plan} view={view} /> : tab === 'reminders' ? <RemindersPanel subjects={subjects} /> : <Boards subjects={subjects} />;

  return (
    <AppShell title="Planner" note={note} actions={subjects.length > 0 && !waiting && (<>
      {/* Last on wide screens, so it stays put when the view choice leaves with the tasks. */}
      <TabBar label="Planner section" className="lg:order-last" value={tab} onChange={choose} items={[{ id: 'tasks', label: 'Tasks' }, { id: 'reminders', label: 'Reminders' }, { id: 'board', label: 'Boards' }]} />
      {tab === 'tasks' && <TabBar label="Planner view" value={view} onChange={chooseView} items={[{ id: 'list', label: 'List' }, { id: 'board', label: 'Columns' }]} />}
    </>)}>
      {body}
    </AppShell>
  );
};
