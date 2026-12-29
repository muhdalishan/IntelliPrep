import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Row } from '../../components/UIComponents';
import { confirmAction, notify } from '../../components/Feedback';
import { apiFetch } from '../../services/apiClient';
import { changePassword, forgetStudent, realAccounts, signOut } from '../../services/authService';
import { disablePush } from '../../services/pushService';
import { FIELD_ROW, problem, ROWS, SettingsSection, SIDE_ROW } from './SettingsSection';

const DEVICE_KEYS = ['prep_subjects', 'nova_name', 'nova_wake', 'nova_muted', 'goal_days'];

const deleteAccount = async () => {
  const ok = await confirmAction({
    title: 'Delete your account?',
    message: 'Your subjects, notes, flashcards, quizzes, reminders and group messages are deleted from our servers for good. This can’t be undone.',
    confirmLabel: 'Delete my account',
    danger: true,
  });
  if (!ok) return;
  try {
    await apiFetch<void>('/auth/account', { method: 'DELETE' });
    await disablePush().catch(() => undefined);
    forgetStudent();
    await signOut();
    window.location.replace('/');
  } catch (error) {
    notify(problem(error, "Couldn't delete your account"), 'error');
  }
};

const clearDeviceData = async () => {
  const ok = await confirmAction({
    title: 'Clear data on this device?',
    message: 'Deletes the subjects, notes, flashcards, quizzes and reminders saved in this browser. This can’t be undone.',
    confirmLabel: 'Clear data',
    danger: true,
  });
  if (!ok) return;
  Object.keys(localStorage)
    .filter(key => key.startsWith('ip_') || DEVICE_KEYS.includes(key))
    .forEach(key => localStorage.removeItem(key));
  window.location.assign('/dashboard');
};

export const AccountSection: React.FC = () => {
  const navigate = useNavigate();
  return (
    <SettingsSection id="account" note="Deleting can't be undone" className={ROWS}>
      <PasswordRow />
      <Row className={SIDE_ROW} title="Clear data on this device" note="Subjects, notes, flashcards, quizzes and reminders saved in this browser">
        <Button variant="secondary" onClick={clearDeviceData}>Clear</Button>
      </Row>
      <Row className={SIDE_ROW} title="Sign out" note="Your work stays saved to your account">
        <Button variant="secondary" onClick={async () => { await signOut(); navigate('/'); }}>Sign out</Button>
      </Row>
      <Row title="Delete my account" note="Removes your account and everything in it from our servers">
        <Button variant="danger" onClick={deleteAccount}>Delete account</Button>
      </Row>
    </SettingsSection>
  );
};

const PasswordRow: React.FC = () => {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await changePassword(password);
    setBusy(false);
    if (!result.ok) { notify(result.error ?? "Couldn't change the password", 'error'); return; }
    setPassword('');
    notify('Password changed', 'success');
  };

  return (
    <Row className={FIELD_ROW} title={<label htmlFor="settings-password">Change password</label>} note={realAccounts ? 'At least 8 characters' : 'Works once accounts are connected'}>
      <form onSubmit={submit} className="flex w-full gap-2">
        <Input id="settings-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} disabled={!realAccounts} placeholder="New password" className="sm:w-52" />
        <Button type="submit" variant="secondary" isLoading={busy} disabled={!realAccounts || password.length < 8}>Change</Button>
      </form>
    </Row>
  );
};
