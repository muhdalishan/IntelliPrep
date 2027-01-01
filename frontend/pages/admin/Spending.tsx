import React, { useEffect, useState } from 'react';
import { Activity, CircleDollarSign, LucideIcon, UserPlus, Users } from 'lucide-react';
import { notify } from '../../components/Feedback';
import { Button, Card, Row } from '../../components/UIComponents';
import { Overview, setDefaultDaily, Show } from '../../services/adminService';
import { DailyUse } from './DailyUse';
import { Features } from './Features';
import { AMOUNT_HINT, asTyped, count, DollarInput, dollars, money } from './money';

const Stat: React.FC<{ icon: LucideIcon; value: string; label: string; note: string }> = ({ icon: Icon, value, label, note }) => (
  <Card className="p-4 lg:p-5">
    <p className="flex items-center gap-2 text-[15px] text-muted"><Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />{label}</p>
    <p className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-.02em] tabular-nums">{value}</p>
    <p className="mt-1 text-[15px] text-muted">{note}</p>
  </Card>
);

const DefaultAmount: React.FC<{ value: number; onSaved: () => void }> = ({ value, onSaved }) => {
  const [text, setText] = useState(asTyped(value));
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(asTyped(value)), [value]);
  const next = dollars(text);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next === null) return;
    setBusy(true);
    try {
      await setDefaultDaily(next);
      notify(`Everyone on the default now gets ${money(next)} a day`, 'success');
      onSaved();
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save that", 'error'); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save}>
      <Row title="Daily budget for everyone" note={next === null ? AMOUNT_HINT : 'Unless a student has their own. Starts again at midnight'} className="py-3">
        <DollarInput aria-label="Default daily budget in dollars" aria-invalid={next === null} value={text} onChange={e => setText(e.target.value)} />
        <Button type="submit" variant="secondary" isLoading={busy} disabled={next === null || asTyped(next) === asTyped(value)}>Save</Button>
      </Row>
    </form>
  );
};

/** The first thing an admin sees: who is here, what it costs, and who is shut out. */
export const Spending: React.FC<{ overview: Overview; onSaved: () => void; onShow: (show: Show) => void }> = ({ overview, onSaved, onShow }) => {
  const held = [
    { show: 'blocked' as const, title: 'Blocked', note: 'Can’t use the app', n: overview.blocked ?? 0 },
    { show: 'paused' as const, title: 'AI paused', note: 'Can read, but not use AI', n: overview.paused },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="grid grid-cols-2 gap-3 lg:gap-4 xl:grid-cols-4">
        <Stat icon={CircleDollarSign} label="Spent today" value={money(overview.cost_today_usd)} note={`${money(overview.cost_month_usd)} in 30 days`} />
        <Stat icon={Activity} label="Active today" value={count(overview.active_today)} note={`${count(overview.requests_today)} AI requests`} />
        <Stat icon={Users} label="Students" value={count(overview.students)} note="in total" />
        <Stat icon={UserPlus} label="New" value={count(overview.new_this_week)} note="in the last 7 days" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card><h2 className="mb-3">Spending</h2><DailyUse days={overview.days} tall /></Card>
        <Card><h2 className="mb-4">By feature <span className="text-[15px] font-normal text-muted">30 days</span></h2><Features features={overview.features} /></Card>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="py-2 lg:py-3"><DefaultAmount value={overview.default_daily_usd} onSaved={onSaved} /></Card>
        <Card className="py-2 lg:py-3">
          {held.map(({ show, title, note, n }) => (
            <button key={show} type="button" onClick={() => onShow(show)} className="flex w-full items-center justify-between gap-4 border-t border-line py-2.5 text-left first:border-0">
              <span><span className="block font-medium">{title}</span><span className="block text-[15px] text-muted">{note}</span></span>
              <span className="text-[20px] font-medium tabular-nums">{count(n)}</span>
            </button>
          ))}
        </Card>
      </div>
    </div>
  );
};
