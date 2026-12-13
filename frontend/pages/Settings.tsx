import React, { useEffect, useRef, useState } from 'react';
import { Camera, Moon, Sun, Bell, AudioLines, User, ShieldAlert, Target, CalendarDays } from 'lucide-react';
import { CalendarLink } from '../components/CalendarLink';
import { AppShell } from '../components/AppShell';
import { useTheme } from '../services/theme';
import { Button, Card, Input, cn } from '../components/UIComponents';
import { NotificationPreferences, getPreferences, telegramLink, updatePreferences } from '../services/reminderService';
import { disablePush, enablePush, pushEnabledHere, pushSupported } from '../services/pushService';
import { changePassword, forgetStudent, realAccounts, signOut } from '../services/authService';
import { apiFetch } from '../services/apiClient';
import { shrinkPhoto, syncProfile, updateProfile } from '../services/profileService';
import { confirmAction, notify } from '../components/Feedback';
import { setShowBoards, useShowBoards } from '../services/boardsPreference';

const Section: React.FC<{ icon: React.ElementType; title: string; description?: string; children: React.ReactNode }> = ({ icon: Icon, title, description, children }) => (
  <section className="border-t border-gray-200 py-8 dark:border-white/[.07]">
    <div className="mb-4 flex items-start gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
      <div>
        <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">{description}</p>}
      </div>
    </div>
    <div className="space-y-4 rounded-lg border border-gray-200 p-4 dark:border-white/[.07]">{children}</div>
  </section>
);

type TabId = 'profile' | 'goal' | 'appearance' | 'nova' | 'notifications' | 'calendar' | 'account';
const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'goal', label: 'Study goal', icon: Target },
  { id: 'appearance', label: 'Appearance', icon: Sun },
  { id: 'nova', label: 'Nova', icon: AudioLines },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'account', label: 'Account and data', icon: ShieldAlert },
];

const Row: React.FC<{ label: React.ReactNode; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
    <div>
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</p>
      {hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

const Toggle: React.FC<{ checked: boolean; onChange: (value: boolean) => void; disabled?: boolean; label: string }> = ({ checked, onChange, disabled, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={cn(
      "relative h-6 w-11 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40",
      checked ? "bg-primary-600" : "bg-slate-300 dark:bg-slate-700"
    )}
  >
    <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
  </button>
);

const speechSupported = typeof window !== 'undefined' && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

export const Settings: React.FC = () => {
  const [tab, setTab] = useState<TabId>('profile');
  // Every category is on one page; the list on the left jumps to one and follows your scroll.
  const scroller = useRef<HTMLElement>(null);
  const jump = (id: TabId) => {
    setTab(id);
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const onScroll = () => {
      const top = root.getBoundingClientRect().top;
      let current: TabId = 'profile';
      root.querySelectorAll<HTMLElement>('[data-section]').forEach(el => {
        if (el.getBoundingClientRect().top - top < 120) current = el.dataset.section as TabId;
      });
      setTab(current);
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, []);
  const [name, setName] = useState(() => localStorage.getItem('userName') || '');
  const [photo, setPhoto] = useState(() => localStorage.getItem('profilePic') || '');
  const [saved, setSaved] = useState(false);
  const email = localStorage.getItem('userEmail') || '';

  const [goalDays, setGoalDays] = useState(() => Number(localStorage.getItem('goal_days') || 5));
  const { theme, setTheme: applyTheme } = useTheme();
  const dark = theme === 'dark';
  const showBoards = useShowBoards();
  const [novaName, setNovaName] = useState(() => localStorage.getItem('nova_name') || 'Nova');
  const [wake, setWake] = useState(() => localStorage.getItem('nova_wake') === 'true');
  const [voiceReplies, setVoiceReplies] = useState(() => localStorage.getItem('nova_muted') !== 'true');
  const [notifications, setNotifications] = useState(() => ('Notification' in window ? Notification.permission : 'denied'));
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [prefsError, setPrefsError] = useState(false);
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');

  const [phone, setPhone] = useState('');
  const [pushHere, setPushHere] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => {
    getPreferences()
      .then(p => {
        setPrefs(p);
        setQuietStart(p.quiet_hours_start?.slice(0, 5) ?? '');
        setQuietEnd(p.quiet_hours_end?.slice(0, 5) ?? '');
        setPhone(p.phone ?? '');
      })
      .catch(() => setPrefsError(true));
    pushEnabledHere().then(setPushHere).catch(() => setPushHere(false));
  }, []);

  const togglePush = async () => {
    if (!prefs?.push_public_key) return;
    setPushBusy(true);
    try {
      if (pushHere) {
        await disablePush();
        setPushHere(false);
        notify('Push notifications off on this browser', 'success');
      } else {
        await enablePush(prefs.push_public_key);
        setPushHere(true);
        setNotifications('granted');
        notify('Push notifications on. Pick “Browser push” when you set a reminder.', 'success');
      }
      setPrefs(await getPreferences());
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't change push notifications.", 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const savePhone = async () => {
    try {
      const updated = await updatePreferences({ phone: phone.trim() });
      setPrefs(updated);
      setPhone(updated.phone ?? '');
      notify(updated.phone ? 'Phone number saved' : 'Phone number removed', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't save the phone number.", 'error');
    }
  };

  const setWeeklyEmail = async (on: boolean) => {
    try {
      setPrefs(await updatePreferences({ weekly_email: on }));
      notify(on ? 'Weekly email on: it arrives on Sunday evenings' : 'Weekly email off', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't change the weekly email.", 'error');
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordBusy(true);
    const result = await changePassword(newPassword);
    setPasswordBusy(false);
    if (result.ok) {
      setNewPassword('');
      notify('Password changed', 'success');
    } else {
      notify(result.error ?? "Couldn't change the password.", 'error');
    }
  };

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
      notify(error instanceof Error ? error.message : "Couldn't delete your account.", 'error');
    }
  };

  const connectTelegram = async () => {
    try {
      const { url } = await telegramLink();
      window.open(url, '_blank', 'noopener');
      notify('Tap Start in the Telegram bot, then come back here.', 'info');
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't start linking Telegram.", 'error');
    }
  };

  const saveQuietHours = async () => {
    const [start, end] = [quietStart, quietEnd];
    try {
      setPrefs(await updatePreferences({
        quiet_hours_start: start || null,
        quiet_hours_end: end || null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }));
      notify(start && end ? `Quiet from ${start} to ${end}` : 'Quiet hours off', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't save quiet hours.", 'error');
    }
  };

  // Name, photo and goal come from the account, so another device's changes show up here.
  useEffect(() => {
    syncProfile().then(() => {
      setName(localStorage.getItem('userName') || '');
      setPhoto(localStorage.getItem('profilePic') || '');
      setGoalDays(Number(localStorage.getItem('goal_days') || 5));
    });
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const hadPhoto = Boolean(localStorage.getItem('profilePic'));
    try {
      await updateProfile({
        full_name: name.trim() || 'Student',
        ...(photo ? { avatar_url: photo } : hadPhoto ? { remove_avatar: true } : {}),
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't save your profile.", 'error');
      return;
    }
    setSaved(true);
    notify('Profile saved', 'success');
    window.setTimeout(() => setSaved(false), 2000);
  };

  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't use that photo.", 'error');
    }
  };

  const saveGoal = async (days: number) => {
    const previous = goalDays;
    setGoalDays(days);
    try {
      await updateProfile({ study_goal_days: days });
    } catch (error) {
      setGoalDays(previous);
      notify(error instanceof Error ? error.message : "Couldn't save your goal.", 'error');
    }
  };

  const setTheme = (isDark: boolean) => applyTheme(isDark ? 'dark' : 'light');

  const saveNova = (changes: { name?: string; wake?: boolean; voice?: boolean }) => {
    if (changes.name !== undefined) localStorage.setItem('nova_name', changes.name.trim() || 'Nova');
    if (changes.wake !== undefined) localStorage.setItem('nova_wake', String(changes.wake));
    if (changes.voice !== undefined) localStorage.setItem('nova_muted', String(!changes.voice));
    window.dispatchEvent(new Event('nova-settings'));
  };

  const askNotifications = async () => {
    if (!('Notification' in window)) return;
    setNotifications(await Notification.requestPermission());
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
      .filter(key => key.startsWith('ip_') || ['prep_subjects', 'nova_name', 'nova_wake', 'nova_muted', 'goal_days'].includes(key))
      .forEach(key => localStorage.removeItem(key));
    window.location.assign('/dashboard');
  };

  return (
    <AppShell title="Settings" bodyClassName="flex flex-col overflow-hidden md:flex-row">
      {/* Categories stay put on the left; only the chosen category scrolls on the right. */}
      <nav className="shrink-0 border-b border-gray-200 dark:border-white/[.07] md:w-60 md:border-b-0 md:border-r" aria-label="Settings">
        <p className="hidden px-5 pb-2 pt-6 text-xs font-medium text-gray-500 md:block">Settings</p>
        <div className="flex gap-1 overflow-x-auto p-2 no-scrollbar md:flex-col md:px-3 md:pt-0">
          {TABS.map(item => (
            <button
              key={item.id}
              onClick={() => jump(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={cn(
                "flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium transition-colors",
                tab === item.id
                  ? "bg-gray-100 text-gray-900 dark:bg-white/[.07] dark:text-white"
                  : "text-gray-600 hover:bg-gray-100/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/[.04] dark:hover:text-gray-100"
              )}
            >
              <item.icon className="h-4 w-4 shrink-0 opacity-80" /> {item.label}
            </button>
          ))}
        </div>
      </nav>
      <main ref={scroller} className="min-h-0 flex-1 overflow-y-auto scroll-smooth">
        <div className="mx-auto max-w-2xl px-4 py-8 pb-[60vh] sm:px-8">

        <div id="settings-profile" data-section="profile" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={User} title="Profile" description="How you appear to your study groups.">
          <form onSubmit={saveProfile} className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <label className="relative h-20 w-20 shrink-0 cursor-pointer overflow-hidden rounded-full bg-gray-200 text-2xl font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200">
              {photo ? <img src={photo} alt="Your profile photo" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center">{(name || 'S').charAt(0).toUpperCase()}</span>}
              <span className="absolute inset-x-0 bottom-0 flex justify-center bg-black/50 py-1"><Camera className="h-3.5 w-3.5" /></span>
              <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} aria-label="Change profile photo" />
            </label>
            <div className="flex-1 space-y-3">
              <label className="block text-xs font-semibold text-slate-500">
                Name
                <Input value={name} onChange={e => setName(e.target.value)} maxLength={60} className="mt-1" />
              </label>
              <p className="text-xs text-slate-500">Email: <span className="font-semibold text-slate-700 dark:text-slate-200">{email || 'not set'}</span></p>
              <Button type="submit" size="sm">{saved ? 'Saved' : 'Save profile'}</Button>
            </div>
          </form>
        </Section>
        </div>

        <div id="settings-goal" data-section="goal" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={Target} title="Study goal">
          <Row label="Days a week I want to study" hint="Shown in each subject next to the days you actually studied.">
            <select
              value={goalDays}
              onChange={e => saveGoal(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n} day{n === 1 ? '' : 's'}</option>)}
            </select>
          </Row>
        </Section>
        </div>

        <div id="settings-appearance" data-section="appearance" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={dark ? Moon : Sun} title="Appearance">
          <Row label="Theme">
            <div className="flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
              {[{ value: false, label: 'Light', icon: Sun }, { value: true, label: 'Dark', icon: Moon }].map(option => (
                <button key={option.label} onClick={() => setTheme(option.value)}
                  className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold", dark === option.value ? "bg-primary-600 text-white" : "text-slate-500")}>
                  <option.icon className="h-3.5 w-3.5" /> {option.label}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Boards in subjects" hint="Sticky notes and drawing canvases, under Plan. Off by default unless you're in a study group.">
            <Toggle checked={showBoards} onChange={setShowBoards} label="Show Boards in subjects" />
          </Row>
        </Section>
        </div>

        <div id="settings-nova" data-section="nova" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={AudioLines} title="Nova, your study assistant" description={speechSupported ? undefined : 'Tap the mic to talk to Nova. The “Hey Nova” wake word needs Chrome, Edge or Safari.'}>
          <Row label="Assistant name" hint="You wake it by saying “Hey” and this name.">
            <Input value={novaName} maxLength={20} className="w-40"
              onChange={e => setNovaName(e.target.value.replace(/[^a-zA-Z ]/g, ''))}
              onBlur={() => saveNova({ name: novaName })} />
          </Row>
          <Row label={`Listen for “Hey ${novaName || 'Nova'}”`} hint="Keeps the microphone on while IntelliPrep is open, listening only for the name (Chrome sends that to Google). What you say after it goes to IntelliPrep's AI to be written out.">
            <Toggle label="Wake word" checked={wake} disabled={!speechSupported} onChange={value => { setWake(value); saveNova({ wake: value }); }} />
          </Row>
          <Row label="Speak replies out loud" hint="When you talk to Nova, it answers out loud. Typed questions get written answers.">
            <Toggle label="Speak replies" checked={voiceReplies} onChange={value => { setVoiceReplies(value); saveNova({ voice: value }); }} />
          </Row>
        </Section>
        </div>

        <div id="settings-notifications" data-section="notifications" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={Bell} title="Notifications">
          <Row label="Reminder pop-ups" hint="Show reminders as desktop notifications while IntelliPrep is open.">
            {notifications === 'granted'
              ? <span className="text-xs font-bold text-emerald-600">On</span>
              : notifications === 'denied'
                ? <span className="text-xs text-slate-500">Blocked in browser settings</span>
                : <Button size="sm" variant="secondary" onClick={askNotifications}>Turn on</Button>}
          </Row>
          <Row label="Telegram reminders" hint="Reminders sent to your Telegram, even when IntelliPrep is closed.">
            {prefsError ? <span className="text-xs text-slate-500">Can't reach the server</span>
              : !prefs ? <span className="text-xs text-slate-400">Checking…</span>
              : prefs.telegram_linked ? <span className="text-xs font-bold text-emerald-600">Connected</span>
              : prefs.channels_available.includes('telegram') ? <Button size="sm" variant="secondary" onClick={connectTelegram}>Connect Telegram</Button>
              : <span className="text-xs text-slate-500">Not set up on this server yet</span>}
          </Row>
          <Row label="Browser push" hint="Reminders pop up on this device even when IntelliPrep is closed.">
            {prefsError ? <span className="text-xs text-slate-500">Can't reach the server</span>
              : !prefs ? <span className="text-xs text-slate-400">Checking…</span>
              : !prefs.push_public_key ? <span className="text-xs text-slate-500">Not set up on this server yet</span>
              : !pushSupported() ? <span className="text-xs text-slate-500">This browser doesn't support it</span>
              : <Toggle label="Browser push" checked={pushHere} disabled={pushBusy} onChange={togglePush} />}
          </Row>
          <Row label="Phone for SMS and WhatsApp" hint="With the country code, e.g. +92 300 1234567.">
            {prefsError ? <span className="text-xs text-slate-500">Can't reach the server</span>
              : prefs && !prefs.channels_available.some(c => c === 'sms' || c === 'whatsapp')
                ? <span className="text-xs text-slate-500">Not set up on this server yet</span>
                : (
                  <div className="flex items-center gap-2 text-xs">
                    <input type="tel" aria-label="Phone number" value={phone} onChange={e => setPhone(e.target.value)} disabled={!prefs} placeholder="+92 300 1234567" className="w-40 rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900" />
                    <Button size="sm" variant="secondary" disabled={!prefs || phone.trim() === (prefs.phone ?? '')} onClick={savePhone}>Save</Button>
                  </div>
                )}
          </Row>
          <Row label="Quiet hours" hint="Reminders outside the app wait until quiet hours end. In-app reminders still show.">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input type="time" aria-label="Quiet from" value={quietStart} onChange={e => setQuietStart(e.target.value)} disabled={!prefs} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900" />
              <span className="text-slate-400">to</span>
              <input type="time" aria-label="Quiet until" value={quietEnd} onChange={e => setQuietEnd(e.target.value)} disabled={!prefs} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900" />
              <Button size="sm" variant="secondary" disabled={!prefs} onClick={saveQuietHours}>Save</Button>
            </div>
          </Row>
          <Row label="Weekly progress email" hint="A short summary of your week, on Sunday evenings.">
            {prefs && !prefs.weekly_email_available
              ? <span className="text-xs text-slate-500">Not set up on this server yet</span>
              : <Toggle label="Weekly email" checked={prefs?.weekly_email ?? false} disabled={!prefs} onChange={setWeeklyEmail} />}
          </Row>
        </Section>
        </div>

        <div id="settings-calendar" data-section="calendar" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={CalendarDays} title="Calendar" description="Your exam dates, classes and reminders, in the calendar you already use.">
          <CalendarLink />
        </Section>
        </div>

        <div id="settings-account" data-section="account" className="scroll-mt-6 [&:first-child>section]:border-t-0 [&:first-child>section]:pt-0">
        <Section icon={ShieldAlert} title="Account and data">
          <Row label="Change password" hint={realAccounts ? 'At least 8 characters.' : 'Works once accounts are connected.'}>
            <form onSubmit={savePassword} className="flex items-center gap-2 text-xs">
              <input type="password" autoComplete="new-password" aria-label="New password" value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={!realAccounts} placeholder="New password" className="w-40 rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900" />
              <Button size="sm" variant="secondary" type="submit" disabled={!realAccounts || passwordBusy || newPassword.length < 8}>Change</Button>
            </form>
          </Row>
          <Row label="Delete my account" hint="Removes your account and everything in it from our servers.">
            <Button size="sm" variant="danger" onClick={deleteAccount}>Delete account</Button>
          </Row>
          <Row label="Clear data on this device" hint="Removes subjects, notes, flashcards, quizzes and reminders saved in this browser.">
            <Button size="sm" variant="secondary" onClick={clearDeviceData}>Clear</Button>
          </Row>
        </Section>
        </div>

        </div>
      </main>
    </AppShell>
  );
};

