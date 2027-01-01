import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { RowsSkeleton } from '../components/Skeleton';
import { Button, Card, EmptyState, TabBar } from '../components/UIComponents';
import { getLog, getOverview, LogEntry, Overview, Show, useIsAdmin } from '../services/adminService';
import { NotFound } from './InfoPages';
import { History } from './admin/History';
import { Spending } from './admin/Spending';
import { Students } from './admin/Students';

type Tab = 'overview' | 'students' | 'history';
const TABS: { id: Tab; label: string }[] = [{ id: 'overview', label: 'Overview' }, { id: 'students', label: 'Students' }, { id: 'history', label: 'History' }];

const Panel: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(t => t.id === params.get('tab'))?.id ?? 'overview';
  const [overview, setOverview] = useState<Overview | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const [show, setShow] = useState<Show>('all');
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([getOverview(), getLog()]).then(([o, l]) => { setOverview(o); setLog(l); }).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);
  const open = (next: Tab) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true });

  return (
    <AppShell title="Admin" actions={overview && <TabBar label="Admin section" items={TABS} value={tab} onChange={next => { setShow('all'); open(next); }} />}>
      {!overview ? (failed
        ? <Card><EmptyState pose="oops" title="Couldn’t load the admin page" note="Check your connection and try again" action={<Button onClick={load}>Try again</Button>} /></Card>
        : <Card className="min-h-72"><RowsSkeleton label="Loading" rows={4} /></Card>)
        : tab === 'overview' ? <Spending overview={overview} onSaved={load} onShow={next => { setShow(next); open('students'); }} />
          : tab === 'students' ? <Students first={show} defaultDaily={overview.default_daily_usd} onChange={load} />
            : <Card><History log={log} /></Card>}
    </AppShell>
  );
};

/** For admins only. Anyone else gets the ordinary "not found" page, and nothing from the server. */
export const Admin: React.FC = () => {
  const admin = useIsAdmin();
  if (admin === null) return <div className="flex-1" aria-busy="true" />;
  return admin ? <Panel /> : <div className="min-h-0 min-w-0 flex-1 overflow-y-auto"><NotFound /></div>;
};
