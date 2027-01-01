import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button, Input } from '../../components/UIComponents';
import { Disclosure } from '../../components/Disclosure';
import { confirmAction, notify } from '../../components/Feedback';
import { apiFetch } from '../../services/apiClient';
import { changePassword, forgetStudent, realAccounts, signOut } from '../../services/authService';
import { disablePush } from '../../services/pushService';
import { problem, SettingRow, SettingsGroup } from './SettingsSection';

const DEVICE_KEYS = ['prep_subjects', 'nova_name', 'nova_wake', 'nova_muted', 'goal_days', 'show_boards'];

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

export const AccountSection: React.FC = () => (
  <SettingsGroup id="settings-account" title="Account">
    <button type="button" onClick={() => void signOut()} className="flex min-h-12 w-full items-center justify-between gap-4 rounded-item text-left">
      Sign out<LogOut className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
    </button>
    <Disclosure label="More account options">
      <div className="divide-y divide-line pb-1">
        <PasswordRow />
        <SettingRow title="Clear data on this device" note="Subjects, notes, flashcards, quizzes and reminders saved in this browser">
          <Button variant="secondary" size="sm" aria-label="Clear data on this device" onClick={() => void clearDeviceData()}>Clear</Button>
        </SettingRow>
        <SettingRow title="Delete account" note="Removes your account and everything in it from our servers">
          <Button variant="danger" size="sm" aria-label="Delete account" onClick={() => void deleteAccount()}>Delete</Button>
        </SettingRow>
      </div>
    </Disclosure>
  </SettingsGroup>
);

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
    <SettingRow title="Change password" note={realAccounts ? 'At least 8 characters' : 'Works once accounts are connected'} field="settings-password">
      <form onSubmit={submit} className="flex min-w-0 items-center gap-2">
        <Input id="settings-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} disabled={!realAccounts} placeholder="New password" className="w-48 min-w-0 flex-1" />
        <Button type="submit" variant="secondary" isLoading={busy} disabled={!realAccounts || password.length < 8}>Change</Button>
      </form>
    </SettingRow>
  );
};
