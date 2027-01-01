import React, { useState } from 'react';
import { confirmAction, notify } from '../../components/Feedback';
import { Button, Field, Input, Row, Switch } from '../../components/UIComponents';
import { deleteStudent, setAdmin, setBlocked, setPaused, Student } from '../../services/adminService';

export type Save = (change: () => Promise<Student>, done: string) => Promise<boolean>;
const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** What a student is let into: AI, the admin page, the app at all. */
export const Access: React.FC<{ student: Student; busy: boolean; save: Save; startBlocking: boolean; onDeleted: () => void }> = ({ student, busy, save, startBlocking, onDeleted }) => {
  const [form, setForm] = useState<'block' | 'delete' | null>(startBlocking && !student.admin && !student.blocked_at ? 'block' : null);
  const [reason, setReason] = useState('');
  const [email, setEmail] = useState('');
  const [deleting, setDeleting] = useState(false);

  const toggleAdmin = async (admin: boolean) => {
    const sure = await confirmAction(admin
      ? { title: `Make ${student.name} an admin?`, message: 'They will see every student, and can change budgets, block and delete.', confirmLabel: 'Make admin' }
      : { title: `Remove ${student.name} as an admin?`, confirmLabel: 'Remove', danger: true });
    if (sure) await save(() => setAdmin(student.id, admin), admin ? `${student.name} is now an admin` : `${student.name} is no longer an admin`);
  };
  const block = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await save(() => setBlocked(student.id, true, reason.trim()), `${student.name} is blocked`)) { setForm(null); setReason(''); }
  };
  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    try {
      await deleteStudent(student.id, email.trim());
      notify(`${student.name}’s account is deleted`, 'success');
      onDeleted();
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't delete the account", 'error'); setDeleting(false); }
  };

  return (
    <>
      <Row title="AI features" note={student.paused ? 'Paused. They can still read their notes and past work' : 'Ollie, quizzes, summaries and everything else that uses AI'}>
        <Switch label="AI features" checked={!student.paused} disabled={busy} onChange={on => save(() => setPaused(student.id, !on), on ? 'AI is back on' : 'AI is paused')} />
      </Row>
      <Row title="Admin" note={student.owner ? 'Set on the server, so it can’t be changed here' : student.blocked_at ? 'Unblock them first' : 'Can open this page'}>
        <Switch label="Admin" checked={student.admin} disabled={busy || student.owner || Boolean(student.blocked_at)} onChange={toggleAdmin} />
      </Row>
      {student.blocked_at ? (
        <Row title="Blocked" note={<>Since {day(student.blocked_at)}{student.block_reason && <span className="block [overflow-wrap:anywhere]">“{student.block_reason}”</span>}</>}>
          <Button variant="secondary" disabled={busy} onClick={() => save(() => setBlocked(student.id, false), `${student.name} can use the app again`)}>Unblock</Button>
        </Row>
      ) : (
        <Row title="Block" note={student.admin ? 'Remove them as an admin first' : 'Shuts them out of the whole app. Nothing is deleted, and you can undo it'}>
          {form !== 'block' && <Button variant="danger" disabled={busy || student.admin} onClick={() => setForm('block')}>Block</Button>}
        </Row>
      )}
      {form === 'block' && !student.blocked_at && (
        <form onSubmit={block} className="mb-4 grid gap-4 rounded-card bg-wash p-4">
          <Field label="Reason (optional)" hint="They will see this">
            <Input autoFocus value={reason} maxLength={200} onChange={e => setReason(e.target.value)} placeholder="For example, spam in study groups" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" variant="danger" isLoading={busy}>Block {student.name.split(' ')[0]}</Button>
          </div>
        </form>
      )}
      <Row title="Delete account" note={student.admin ? 'Remove them as an admin first' : 'Their subjects, notes and messages go for good'}>
        {form !== 'delete' && <Button variant="danger" disabled={busy || student.admin} onClick={() => setForm('delete')}>Delete</Button>}
      </Row>
      {form === 'delete' && (
        <form onSubmit={remove} className="mb-4 grid gap-4 rounded-card bg-wash p-4">
          <Field label="Type their email to confirm" hint={<>{student.email}<span className="block">This can’t be undone</span></>}>
            <Input autoFocus type="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" variant="danger" isLoading={deleting} disabled={email.trim().toLowerCase() !== student.email.toLowerCase()}>Delete for good</Button>
          </div>
        </form>
      )}
    </>
  );
};
