import React, { useCallback, useEffect, useState } from 'react';
import { notify } from '../../components/Feedback';
import { Button, Modal, Row, Spinner, TabBar } from '../../components/UIComponents';
import { addBonus, getStudent, setDaily, Student, StudentDetail } from '../../services/adminService';
import { Access, Save } from './Access';
import { DailyUse } from './DailyUse';
import { Features, minutes } from './Features';
import { History } from './History';
import { AMOUNT_HINT, asTyped, DollarInput, dollars, MOST, money } from './money';

type Tab = 'budget' | 'access' | 'use' | 'history';
const TABS: { id: Tab; label: string }[] = [{ id: 'budget', label: 'Budget' }, { id: 'access', label: 'Access' }, { id: 'use', label: 'AI use' }, { id: 'history', label: 'History' }];
const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** One student: their use, and everything an admin can change. */
export const StudentDialog: React.FC<{
  student: Student;
  /** Opens with the block form ready. */
  blocking: boolean;
  defaultDaily: number;
  onChange: () => void;
  onDeleted: () => void;
  onClose: () => void;
}> = ({ student: opened, blocking, defaultDaily, onChange, onDeleted, onClose }) => {
  const [tab, setTab] = useState<Tab>(blocking ? 'access' : 'budget');
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [latest, setLatest] = useState(opened);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [daily, setDailyText] = useState(asTyped(opened.daily_usd));
  const [extra, setExtra] = useState('');
  const student = detail?.student ?? latest;

  const load = useCallback(() => { setFailed(false); return getStudent(opened.id).then(setDetail).catch(() => setFailed(true)); }, [opened.id]);
  useEffect(() => { load(); }, [load]);

  const save: Save = async (change, done) => {
    setBusy(true);
    try {
      const next = await change();
      setLatest(next);
      onChange();
      setDailyText(asTyped(next.daily_usd));
      setDetail(d => d && { ...d, student: next });
      notify(done, 'success');
      await load();
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't save that", 'error');
      return false;
    } finally { setBusy(false); }
  };

  const dailyUsd = dollars(daily), extraUsd = dollars(extra);
  return (
    <Modal title={student.name} note={student.email} onClose={onClose} wide>
      <p className="text-muted">
        Joined {day(student.joined)}, {student.subjects} subject{student.subjects === 1 ? '' : 's'}, {student.last_used ? `last used AI ${day(`${student.last_used}T00:00`)}` : 'hasn’t used AI yet'}
      </p>
      <dl className="my-5 grid grid-cols-3 gap-3">
        {[[`of ${money(student.daily_usd)} today`, money(student.used_today_usd)], ['in 30 days', money(student.used_month_usd)], ['of live voice', minutes(student.live_seconds_month)]].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-card bg-wash px-3 py-3 sm:px-4"><dt className="text-[14px] leading-snug text-muted">{label}</dt><dd className="text-[20px] font-medium tabular-nums">{value}</dd></div>
        ))}
      </dl>
      <TabBar<Tab> label="About this student" items={TABS} value={tab} onChange={setTab} className="mb-2" />
      <div className="min-h-[19rem]">
      {tab === 'budget' && <>
      <form onSubmit={e => { e.preventDefault(); if (dailyUsd !== null) save(() => setDaily(student.id, dailyUsd), `${student.name} now gets ${money(dailyUsd)} a day`); }}>
        <Row title="Daily budget" note={dailyUsd === null ? AMOUNT_HINT : student.custom_daily ? `Their own amount. The default is ${money(defaultDaily)}` : 'The default, like everyone else'}>
          {student.custom_daily && <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(() => setDaily(student.id, null), `${student.name} is back on the default`)}>Use default</Button>}
          <DollarInput aria-label="Daily budget in dollars" aria-invalid={dailyUsd === null} value={daily} onChange={e => setDailyText(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy || dailyUsd === null || asTyped(dailyUsd) === asTyped(student.daily_usd)}>Save</Button>
        </Row>
      </form>
      <form onSubmit={e => { e.preventDefault(); if (extraUsd) save(() => addBonus(student.id, extraUsd), `Gave ${student.name} ${money(extraUsd)} extra`).then(saved => { if (saved) setExtra(''); }); }}>
        <Row title="Extra budget" note={extra && extraUsd === null ? AMOUNT_HINT : `${student.bonus_usd > 0 ? money(student.bonus_usd) : 'None'} left. Used after the day’s budget runs out, and it doesn’t expire`}>
          {student.bonus_usd > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(() => addBonus(student.id, -Math.min(student.bonus_usd, MOST)), 'Extra budget taken back')}>Take back</Button>}
          <DollarInput aria-label="Extra budget to give, in dollars" aria-invalid={extra !== '' && extraUsd === null} placeholder="1.00" value={extra} onChange={e => setExtra(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy || !extraUsd}>Give</Button>
        </Row>
      </form>
      </>}
      {tab === 'access' && <Access student={student} busy={busy} save={save} startBlocking={blocking} onDeleted={onDeleted} />}
      {(tab === 'use' || tab === 'history') && (detail ? (tab === 'use' ? (
        <div className="grid gap-8 pb-4 pt-4">
          <DailyUse days={detail.days} />
          <section><h3 className="mb-3">By feature <span className="font-normal text-muted">last 30 days</span></h3><Features features={detail.features} /></section>
        </div>
      ) : <div className="py-2"><History log={detail.log} about /></div>)
        : failed ? <div className="py-8"><p className="mb-3 text-danger">Couldn’t load this</p><Button size="sm" variant="secondary" onClick={load}>Try again</Button></div>
          : <div className="grid h-52 place-items-center" role="status" aria-label="Loading"><Spinner /></div>)}
      </div>
    </Modal>
  );
};
