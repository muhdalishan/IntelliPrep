import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Button, Card, EmptyState, TabBar } from '../components/UIComponents';
import { RemindersPanel } from '../components/RemindersPanel';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { useShowBoards } from '../services/boardsPreference';
import { Boards } from './planner/Boards';
import { TaskPlan } from './planner/TaskPlan';
import { usePlannerTasks } from './planner/usePlannerTasks';
import { count, inDays, read, remember } from './planner/words';

// Everything the student plans, across all subjects: their tasks, reminders and (when enabled) boards.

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
  const [params, setParams] = useSearchParams();
  const plan = usePlannerTasks();
  const { byId } = useSubjectProgress();
  const showBoards = useShowBoards();
  const requestedTab = params.get('tab');
  const [tab, setTab] = useState<Tab>(() => asTab(requestedTab ?? read('ip_planner_tab', 'tasks')));
  const [view, setView] = useState(firstView);
  const chooseView = (next: View) => { setView(next); remember('ip_plan_view', next); };
  const subjectParam = params.get('subject');
  const activeTab: Tab = tab === 'board' && !showBoards && requestedTab !== 'board' ? 'tasks' : tab;
  const choose = (next: Tab) => {
    setTab(next);
    remember('ip_planner_tab', next);
    const nextParams = new URLSearchParams(params);
    nextParams.set('tab', next);
    setParams(nextParams, { replace: true });
  };
  const chooseSubject = (id: string) => {
    const nextParams = new URLSearchParams(params);
    if (id === 'all') nextParams.delete('subject');
    else nextParams.set('subject', id);
    setParams(nextParams, { replace: true });
  };
  const { subjects, tasks, waiting, failed, retry } = plan;

  const papers = subjects.map(s => byId[s.id]?.daysLeft ?? -1).filter(days => days >= 0);
  const left = tasks.filter(t => t.status !== 'mastered').length;
  const note = waiting || !subjects.length ? undefined
    : [tasks.length > 0 && (left ? `${count(left, 'task')} to go` : 'Every task mastered'), papers.length > 0 && `next paper ${inDays(Math.min(...papers))}`].filter(Boolean).join(', ').replace(/^n/, 'N') || undefined;

  const filteredSubject = subjects.find(s => s.id === subjectParam);
  const tabItems: { id: Tab; label: string }[] = [
    { id: 'tasks', label: 'Tasks' },
    { id: 'reminders', label: 'Reminders' },
    ...(showBoards || requestedTab === 'board' ? [{ id: 'board' as const, label: 'Boards' }] : []),
  ];

  let body: React.ReactNode;
  if (waiting) body = <Placeholder />;
  else if (!subjects.length) body = (
    <Card>{failed
      ? <EmptyState pose="oops" title="Couldn't load your planner" note="Check your connection, then try again" action={<Button onClick={retry}>Try again</Button>} />
      : <EmptyState title="Start with a subject" note="Its tasks and reminders show up here" action={<Button onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>} />}
    </Card>
  );
  else body = activeTab === 'tasks'
    ? <TaskPlan plan={plan} view={view} onViewChange={chooseView} subjectFilter={subjectParam} onSubjectChange={chooseSubject} />
    : activeTab === 'reminders'
      ? <RemindersPanel subjectKey={filteredSubject?.id} subjectName={filteredSubject?.name} subjects={filteredSubject ? undefined : subjects} />
      : <Boards subjects={subjects} />;

  return (
    <AppShell title="Planner" note={note} actions={subjects.length > 0 && !waiting && (
      <TabBar label="Planner section" value={activeTab} onChange={choose} items={tabItems} />
    )}>
      {body}
    </AppShell>
  );
};
