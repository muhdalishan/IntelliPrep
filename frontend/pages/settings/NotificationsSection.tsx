import React, { useEffect, useState } from 'react';
import { Badge, Button, Input, Row, Spinner, Switch } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import { disablePush, enablePush, pushEnabledHere, pushSupported } from '../../services/pushService';
import { telegramLink } from '../../services/reminderService';
import { QuietHours } from './QuietHours';
import { FIELD_ROW, problem, ROWS, SettingsSection, SIDE_ROW } from './SettingsSection';
import type { Preferences } from './usePreferences';

const Status: React.FC<{ children: string }> = ({ children }) => <p className="text-muted">{children}</p>;
const Unavailable = () => <Status>Not available yet</Status>;

export const NotificationsSection: React.FC<{ preferences: Preferences }> = ({ preferences }) => {
  const { prefs, failed, reload } = preferences;
  const [permission, setPermission] = useState<NotificationPermission>(() => ('Notification' in window ? Notification.permission : 'denied'));
  const askPermission = async () => {
    if ('Notification' in window) setPermission(await Notification.requestPermission());
  };

  return (
    <SettingsSection id="notifications" note="Where your reminders reach you, and when they should wait" className={ROWS}>
      <Row className={SIDE_ROW} title="Reminder pop-ups" note={permission === 'denied' ? "To turn these on, allow notifications in your browser's settings for this site" : 'On this device, while IntelliPrep is open'}>
        {permission === 'granted' ? <Badge>On</Badge>
          : permission === 'denied' ? <Badge>Blocked</Badge>
          : <Button variant="secondary" onClick={askPermission}>Turn on</Button>}
      </Row>
      {prefs ? <Channels preferences={{ ...preferences, prefs }} onPermission={() => setPermission('granted')} />
        : failed ? (
          <Row title="Can't reach the server" note="Push, Telegram, SMS, email and quiet hours will show here once it answers">
            <Button variant="secondary" onClick={reload}>Try again</Button>
          </Row>
        ) : (
          <div role="status" className="flex items-center gap-3 border-t border-line py-6 text-muted"><Spinner />Loading the other ways to reach you</div>
        )}
    </SettingsSection>
  );
};

type Loaded = Preferences & { prefs: NonNullable<Preferences['prefs']> };

const Channels: React.FC<{ preferences: Loaded; onPermission: () => void }> = ({ preferences, onPermission }) => {
  const { prefs, save } = preferences;

  const canConnect = !prefs.telegram_linked && prefs.channels_available.includes('telegram');

  const setWeeklyEmail = async (on: boolean) => {
    if (await save({ weekly_email: on }, "Couldn't change the weekly email")) {
      notify(on ? 'Weekly email on: it arrives on Sunday evenings' : 'Weekly email off', 'success');
    }
  };

  const connectTelegram = async () => {
    try {
      const { url } = await telegramLink();
      window.open(url, '_blank', 'noopener');
      notify('Tap Start in the Telegram bot, then come back here', 'info');
    } catch (error) {
      notify(problem(error, "Couldn't start linking Telegram"), 'error');
    }
  };

  return (
    <>
      <PushRow preferences={preferences} onPermission={onPermission} />
      <Row className={canConnect ? undefined : SIDE_ROW} title="Telegram reminders" note="Sent to your Telegram, even when IntelliPrep is closed">
        {prefs.telegram_linked ? <Badge>Connected</Badge>
          : canConnect ? <Button variant="secondary" onClick={connectTelegram}>Connect Telegram</Button>
          : <Unavailable />}
      </Row>
      <PhoneRow preferences={preferences} />
      <Row className={SIDE_ROW} title="Weekly progress email" note="A short summary of your week, on Sunday evenings">
        {prefs.weekly_email_available ? <Switch label="Weekly email" checked={prefs.weekly_email} onChange={setWeeklyEmail} /> : <Unavailable />}
      </Row>
      <QuietHours prefs={prefs} save={save} />
    </>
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

  return (
    <Row className={SIDE_ROW} title="Browser push" note="On this device, even when IntelliPrep is closed">
      {!prefs.push_public_key ? <Unavailable />
        : !pushSupported() ? <Status>Not supported here</Status>
        : <Switch label="Browser push" checked={on} disabled={busy} onChange={toggle} />}
    </Row>
  );
};

const PhoneRow: React.FC<{ preferences: Loaded }> = ({ preferences: { prefs, save } }) => {
  const [phone, setPhone] = useState(prefs.phone ?? '');
  const available = prefs.channels_available.some(channel => channel === 'sms' || channel === 'whatsapp');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await save({ phone: phone.trim() }, "Couldn't save the phone number");
    if (!updated) return;
    setPhone(updated.phone ?? '');
    notify(updated.phone ? 'Phone number saved' : 'Phone number removed', 'success');
  };

  if (!available) return <Row className={SIDE_ROW} title="SMS and WhatsApp" note="Reminders to your phone number"><Unavailable /></Row>;
  return (
    <Row className={FIELD_ROW} title={<label htmlFor="settings-phone">Phone for SMS and WhatsApp</label>} note="With the country code">
      <form onSubmit={submit} className="flex w-full gap-2">
        <Input id="settings-phone" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+92 300 1234567" className="sm:w-52" />
        <Button type="submit" variant="secondary" disabled={phone.trim() === (prefs.phone ?? '')}>Save</Button>
      </form>
    </Row>
  );
};
