import React, { useEffect, useState } from 'react';
import { RowsSkeleton } from '../../components/Skeleton';
import { Badge, Button, Input, Switch } from '../../components/UIComponents';
import { CalendarLink } from '../../components/CalendarLink';
import { Disclosure } from '../../components/Disclosure';
import { notify } from '../../components/Feedback';
import { disablePush, enablePush, pushEnabledHere, pushSupported } from '../../services/pushService';
import { telegramLink } from '../../services/reminderService';
import { QuietHours } from './QuietHours';
import { problem, SettingRow, SettingsGroup } from './SettingsSection';
import { useCalendarLink } from './useCalendarLink';
import type { Preferences } from './usePreferences';

type Loaded = Preferences & { prefs: NonNullable<Preferences['prefs']> };

const currentPermission = (): NotificationPermission => ('Notification' in window ? Notification.permission : 'denied');

/** What the closed row says: anything blocked first, then what is already set up. */
const summary = (permission: NotificationPermission, prefs: Preferences['prefs'], calendarOn: boolean) => {
  const on = [
    permission === 'granted' && 'pop-ups',
    prefs?.telegram_linked && 'Telegram',
    prefs?.phone && 'phone',
    prefs?.quiet_hours_start && prefs.quiet_hours_end && 'quiet hours',
    calendarOn && 'calendar link',
  ].filter(part => typeof part === 'string');
  const list = on.length ? `On: ${on.join(', ')}` : '';
  return [permission === 'denied' && 'Pop-ups blocked', list].filter(Boolean).join('. ') || undefined;
};

export const RemindersSection: React.FC<{ preferences: Preferences; openMore: boolean }> = ({ preferences, openMore }) => {
  const calendar = useCalendarLink();
  const [permission, setPermission] = useState(currentPermission);
  const { prefs, failed, reload } = preferences;
  const loaded: Loaded | null = prefs && { ...preferences, prefs };

  return (
    <SettingsGroup id="settings-notifications" title="Reminders">
      {loaded ? (
        <>
          <PushRow preferences={loaded} onPermission={() => setPermission('granted')} />
          {loaded.prefs.weekly_email_available && <WeeklyEmailRow preferences={loaded} />}
        </>
      ) : failed ? (
        <SettingRow title="Can't reach the server"><Button variant="secondary" size="sm" onClick={() => void reload()}>Try again</Button></SettingRow>
      ) : (
        <RowsSkeleton label="Loading your reminder settings" rows={2} />
      )}
      <Disclosure label="More reminder options" status={summary(permission, prefs, Boolean(calendar.link?.url))} defaultOpen={openMore}>
        <div className="divide-y divide-line pb-1">
          <PopUpsRow permission={permission} onPermission={setPermission} />
          {loaded && <TelegramRow preferences={loaded} />}
          {loaded && <PhoneRow preferences={loaded} />}
          {loaded && <QuietHours prefs={loaded.prefs} save={loaded.save} />}
          <CalendarLink calendar={calendar} />
        </div>
      </Disclosure>
    </SettingsGroup>
  );
};

const PushRow: React.FC<{ preferences: Loaded; onPermission: () => void }> = ({ preferences: { prefs, reload }, onPermission }) => {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushEnabledHere().then(setOn).catch(() => setOn(false)); }, []);

  const toggle = async () => {
    if (!prefs.push_public_key) return;
    setBusy(true);
    try {
      if (on) {
        await disablePush();
        setOn(false);
        notify('Push notifications off on this browser', 'success');
      } else {
        await enablePush(prefs.push_public_key);
        setOn(true);
        onPermission();
        notify('Push notifications on. Pick “Browser push” when you set a reminder', 'success');
      }
      await reload();
    } catch (error) {
      notify(problem(error, "Couldn't change push notifications"), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!prefs.push_public_key) return null;
  return (
    <SettingRow title="Browser push on this device">
      {pushSupported() ? <Switch label="Browser push" checked={on} disabled={busy} onChange={() => void toggle()} /> : <span className="text-muted">Not supported here</span>}
    </SettingRow>
  );
};

const WeeklyEmailRow: React.FC<{ preferences: Loaded }> = ({ preferences: { prefs, save } }) => {
  const change = async (on: boolean) => {
    if (await save({ weekly_email: on }, "Couldn't change the weekly email")) {
      notify(on ? 'Weekly email on: it arrives on Sunday evenings' : 'Weekly email off', 'success');
    }
  };
  return <SettingRow title="Weekly progress email"><Switch label="Weekly email" checked={prefs.weekly_email} onChange={on => void change(on)} /></SettingRow>;
};

const PopUpsRow: React.FC<{ permission: NotificationPermission; onPermission: (permission: NotificationPermission) => void }> = ({ permission, onPermission }) => {
  const ask = async () => { if ('Notification' in window) onPermission(await Notification.requestPermission()); };
  return (
    <SettingRow title="Pop-ups" note={permission === 'denied' ? "Allow notifications for this site in your browser's settings" : 'While IntelliPrep is open'}>
      {permission === 'default' ? <Button variant="secondary" size="sm" onClick={() => void ask()}>Turn on</Button> : <Badge>{permission === 'granted' ? 'On' : 'Blocked'}</Badge>}
    </SettingRow>
  );
};

const TelegramRow: React.FC<{ preferences: Loaded }> = ({ preferences: { prefs } }) => {
  const connect = async () => {
    try {
      const { url } = await telegramLink();
      window.open(url, '_blank', 'noopener');
      notify('Tap Start in the Telegram bot, then come back here', 'info');
    } catch (error) {
      notify(problem(error, "Couldn't start linking Telegram"), 'error');
    }
  };
  if (!prefs.telegram_linked && !prefs.channels_available.includes('telegram')) return null;
  return (
    <SettingRow title="Telegram">
      {prefs.telegram_linked ? <Badge>Connected</Badge> : <Button variant="secondary" size="sm" aria-label="Connect Telegram" onClick={() => void connect()}>Connect</Button>}
    </SettingRow>
  );
};

const PhoneRow: React.FC<{ preferences: Loaded }> = ({ preferences: { prefs, save } }) => {
  const saved = prefs.phone ?? '';
  const [phone, setPhone] = useState(saved);
  const available = prefs.channels_available.some(channel => channel === 'sms' || channel === 'whatsapp');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await save({ phone: phone.trim() }, "Couldn't save the phone number");
    if (!updated) return;
    setPhone(updated.phone ?? '');
    notify(updated.phone ? 'Phone number saved' : 'Phone number removed', 'success');
  };

  if (!available) return null;
  return (
    <SettingRow title="Phone for SMS and WhatsApp" note="With the country code" field="settings-phone">
      <form onSubmit={submit} className="flex min-w-0 items-center gap-2">
        <Input id="settings-phone" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+92 300 1234567" className="w-48 min-w-0 flex-1" />
        {phone.trim() !== saved && <Button type="submit" variant="secondary">Save</Button>}
      </form>
    </SettingRow>
  );
};
