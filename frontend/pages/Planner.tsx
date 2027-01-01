import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Button, Card, EmptyState, Select, TabBar } from '../components/UIComponents';
import { RemindersPanel } from '../components/RemindersPanel';
import { useShowBoards } from '../services/boardsPreference';
import { Boards } from './planner/Boards';
import { TaskPlan } from './planner/TaskPlan';
import { usePlannerTasks } from './planner/usePlannerTasks';

// Everything the student plans, across all subjects: their tasks, reminders and (when enabled) boards.

type Tab = 'tasks' | 'reminders' | 'board';
const asTab = (text: string | null): Tab => (text === 'board' || text === 'reminders' ? text : 'tasks');

const Placeholder: React.FC = () => (
  <Card role="status" aria-label="Loading your tasks" className="grid gap-7 py-7">
    {[0, 1, 2, 3].map(i => <div key={i} className="h-4 w-3/5 max-w-80 rounded-item bg-wash" />)}
  </Card>
);

export const Planner: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const plan = usePlannerTasks();
  const showBoards = useShowBoards();
  const requestedTab = params.get('tab');
  const [tab, setTab] = useState<Tab>(() => asTab(requestedTab));
  // The sidebar and links (from Ollie, say) can ask for another tab while the planner is open.
  useEffect(() => setTab(asTab(requestedTab)), [requestedTab]);
  const subjectParam = params.get('subject');
  const activeTab: Tab = tab === 'board' && !showBoards && requestedTab !== 'board' ? 'tasks' : tab;
  const choose = (next: Tab) => {
    setTab(next);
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
  const { subjects, waiting, failed, retry } = plan;

  const filteredSubject = subjects.find(s => s.id === subjectParam);
  const tabItems: { id: Tab; label: string }[] = [
    { id: 'tasks', label: 'Tasks' },
    { id: 'reminders', label: 'Reminders' },
    ...(showBoards || requestedTab === 'board' ? [{ id: 'board' as const, label: 'Boards' }] : []),
  ];

  const subjectPicker = subjects.length > 1 && (
    <Select value={filteredSubject?.id ?? 'all'} onChange={e => chooseSubject(e.target.value)} aria-label="Show subject" className="min-w-0 flex-1 sm:w-56 sm:flex-none">
      <option value="all">All subjects</option>
      {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </Select>
  );

  let body: React.ReactNode;
  if (waiting) body = <Placeholder />;
  else if (!subjects.length) body = (
    <Card>{failed
      ? <EmptyState pose="oops" title="Couldn't load your planner" note="Check your connection, then try again" action={<Button onClick={retry}>Try again</Button>} />
      : <EmptyState title="Start with a subject" note="Its tasks and reminders show up here" action={<Button onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>} />}
    </Card>
  );
  else body = activeTab === 'tasks'
    ? <TaskPlan plan={plan} subjectId={filteredSubject?.id} subjectPicker={subjectPicker} onSubjectChange={chooseSubject} />
    : activeTab === 'reminders'
      ? <><div className="mb-4 flex">{subjectPicker}</div><RemindersPanel subjectKey={filteredSubject?.id} subjectName={filteredSubject?.name} subjects={filteredSubject ? undefined : subjects} /></>
      : <Boards key={subjectParam ?? 'any'} subjects={subjects} first={filteredSubject?.id} />;

  return (
    <AppShell title="Planner" actions={subjects.length > 0 && !waiting && (
      <TabBar label="Planner section" value={activeTab} onChange={choose} items={tabItems} />
    )}>
      {/* The owl stands in the space below the last row. */}
      {activeTab === 'board' ? body : <div className="lg:mb-20">{body}</div>}
    </AppShell>
  );
};
