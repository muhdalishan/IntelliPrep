import React, { useCallback, useEffect, useState } from 'react';
import { confirmAction, notify } from '../../components/Feedback';
import { Button, Input, Modal, Row, Spinner, Switch } from '../../components/UIComponents';
import { addBonus, getStudent, setAdmin, setDaily, setPaused, Student, StudentDetail } from '../../services/adminService';
import { count, DailyUse } from './DailyUse';
import { History } from './History';

const whole = (text: string) => (/^\d{1,6}$/.test(text.trim()) && Number(text) <= 100_000 ? Number(text) : null);

/** One student: their use, and everything an admin can change. */
export const StudentDialog: React.FC<{ student: Student; defaultDaily: number; onChange: (student: Student) => void; onClose: () => void }> = ({ student: opened, defaultDaily, onChange, onClose }) => {
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [daily, setDailyText] = useState(String(opened.daily_credits));
  const [extra, setExtra] = useState('');
  const student = detail?.student ?? opened;

  const load = useCallback(() => { setFailed(false); return getStudent(opened.id).then(setDetail).catch(() => setFailed(true)); }, [opened.id]);
  useEffect(() => { load(); }, [load]);

  const save = async (change: () => Promise<Student>, done: string) => {
    setBusy(true);
    try {
      const next = await change();
      onChange(next);
      setDailyText(String(next.daily_credits));
      setDetail(d => d && { ...d, student: next });
      notify(done, 'success');
      await load();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't save that", 'error');
    } finally { setBusy(false); }
  };

  const dailyNumber = whole(daily), extraNumber = whole(extra);
  const toggleAdmin = async (admin: boolean) => {
    const sure = await confirmAction(admin
      ? { title: `Make ${student.name} an admin?`, message: 'They will see every student and can change anyone’s credits.', confirmLabel: 'Make admin' }
      : { title: `Remove ${student.name} as an admin?`, confirmLabel: 'Remove', danger: true });
    if (sure) save(() => setAdmin(student.id, admin), admin ? `${student.name} is now an admin` : `${student.name} is no longer an admin`);
  };

  return (
    <Modal title={student.name} note={student.email} onClose={onClose} wide>
      {detail ? <DailyUse days={detail.days} className="mb-6 mt-2" />
        : failed ? <div className="py-8"><p className="mb-3 text-danger">Couldn’t load this student’s use</p><Button size="sm" variant="secondary" onClick={load}>Try again</Button></div>
          : <div className="grid h-52 place-items-center" role="status" aria-label="Loading"><Spinner /></div>}
      <form onSubmit={e => { e.preventDefault(); if (dailyNumber !== null) save(() => setDaily(student.id, dailyNumber), `${student.name} now gets ${count(dailyNumber)} a day`); }}>
        <Row title="Credits a day" note={student.custom_daily ? `Their own amount. The default is ${count(defaultDaily)}` : 'The default, like everyone else'} className="first:border-t">
          {student.custom_daily && <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(() => setDaily(student.id, null), `${student.name} is back on the default`)}>Use default</Button>}
          <Input inputMode="numeric" aria-label="Credits a day" aria-invalid={dailyNumber === null} className="w-28" value={daily} onChange={e => setDailyText(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy || dailyNumber === null || dailyNumber === student.daily_credits}>Save</Button>
        </Row>
      </form>
      <form onSubmit={e => { e.preventDefault(); if (extraNumber) save(() => addBonus(student.id, extraNumber), `Gave ${student.name} ${count(extraNumber)} extra`).then(() => setExtra('')); }}>
        <Row title="Extra credits" note={`${count(student.bonus_credits)} left. Used after the day’s amount runs out, and they don’t expire`} className="first:border-t">
          {student.bonus_credits > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(() => addBonus(student.id, -student.bonus_credits), 'Extra credits taken back')}>Take back</Button>}
          <Input inputMode="numeric" aria-label="Extra credits to give" placeholder="100" className="w-28" value={extra} onChange={e => setExtra(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy || !extraNumber}>Give</Button>
        </Row>
      </form>
      <Row title="AI features" note={student.paused ? 'Paused. They can still read their notes and past work' : 'Nova, quizzes, summaries and everything else that uses AI'}>
        <Switch label="AI features" checked={!student.paused} disabled={busy} onChange={on => save(() => setPaused(student.id, !on), on ? 'AI is back on' : 'AI is paused')} />
      </Row>
      <Row title="Admin" note={student.owner ? 'Set on the server, so it can’t be changed here' : 'Can open this page'}>
        <Switch label="Admin" checked={student.admin} disabled={busy || student.owner} onChange={toggleAdmin} />
      </Row>
      {detail && <><h3 className="mb-1 mt-6">History</h3><History log={detail.log} about /></>}
    </Modal>
  );
};
