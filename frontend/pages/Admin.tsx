import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { notify } from '../components/Feedback';
import { Button, Card, EmptyState, Figures, Input, Row } from '../components/UIComponents';
import { getLog, getOverview, LogEntry, Overview, setDefaultDaily, useIsAdmin } from '../services/adminService';
import { NotFound } from './InfoPages';
import { count, DailyUse } from './admin/DailyUse';
import { History } from './admin/History';
import { Students } from './admin/Students';

const DefaultAmount: React.FC<{ value: number; onSaved: () => void }> = ({ value, onSaved }) => {
  const [text, setText] = useState(String(value));
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(String(value)), [value]);
  const next = /^\d{1,6}$/.test(text.trim()) && Number(text) <= 100_000 ? Number(text) : null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next === null) return;
    setBusy(true);
    try {
      await setDefaultDaily(next);
      notify(`Everyone on the default now gets ${count(next)} a day`, 'success');
      onSaved();
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save that", 'error'); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="mt-6 border-t border-line">
      <Row title="Default credits a day" note="For everyone without their own amount. 1 credit is about 750 words of AI reading and writing">
        <Input inputMode="numeric" aria-label="Default credits a day" aria-invalid={next === null} className="w-28" value={text} onChange={e => setText(e.target.value)} />
        <Button type="submit" variant="secondary" isLoading={busy} disabled={next === null || next === value}>Save</Button>
      </Row>
    </form>
  );
};

const Panel: React.FC = () => {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([getOverview(), getLog()]).then(([o, l]) => { setOverview(o); setLog(l); }).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (!overview) {
    return (
      <AppShell title="Admin">
        {failed ? <Card><EmptyState pose="oops" title="Couldn’t load the admin page" note="Check your connection and try again" action={<Button onClick={load}>Try again</Button>} /></Card>
          : <div role="status" aria-label="Loading" className="h-[120px] rounded-[64px] bg-tube" />}
      </AppShell>
    );
  }
  return (
    <AppShell title="Admin">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Figures items={[
          { value: count(overview.students), label: overview.students === 1 ? 'student' : 'students' },
          { value: count(overview.new_this_week), label: 'new this week' },
          { value: count(overview.active_today), label: 'used AI today' },
          { value: count(overview.paused), label: 'paused' },
        ]} />
        <Card>
          <h2 className="mb-3">AI use</h2>
          <DailyUse days={overview.days} />
          <DefaultAmount value={overview.default_daily_credits} onSaved={load} />
        </Card>
        <Students defaultDaily={overview.default_daily_credits} onChange={load} />
        <Card><h2 className="mb-2">History</h2><History log={log} /></Card>
      </div>
    </AppShell>
  );
};

/** For admins only. Anyone else gets the ordinary "not found" page, and nothing from the server. */
export const Admin: React.FC = () => {
  const admin = useIsAdmin();
  if (admin === null) return <div className="min-h-dvh bg-ground" aria-busy="true" />;
  return admin ? <Panel /> : <NotFound />;
};
