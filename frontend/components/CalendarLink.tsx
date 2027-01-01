import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { RowMenu } from './RowMenu';
import { Button, Spinner } from './UIComponents';
import { SettingRow } from '../pages/settings/SettingsSection';
import { confirmAction, notify } from './Feedback';

// The private calendar link: exam dates, classes and reminders in Google Calendar, Apple Calendar
// or Outlook. Anyone with the link can see those, so it can be replaced or turned off.

export interface CalendarUrls {
  url: string | null;
  google_url: string | null;
}

export interface Calendar {
  /** Null while loading, and when the server can't be reached. */
  link: CalendarUrls | null;
  failed: boolean;
  reload: () => void;
  setLink: (link: CalendarUrls) => void;
}

export const CalendarLink: React.FC<{ calendar: Calendar }> = ({ calendar: { link, failed, reload, setLink } }) => {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const make = async (replacing: boolean) => {
    if (replacing) {
      const ok = await confirmAction({
        title: 'Replace your calendar link?',
        message: 'The old link stops working. Calendars that use it need the new one.',
        confirmLabel: 'Replace link',
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      setLink(await apiFetch<CalendarUrls>('/calendar/link', { method: 'POST' }));
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't make the link", 'error');
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    const ok = await confirmAction({
      title: 'Turn off the calendar link?',
      message: 'Calendars that use it stop updating and show nothing new.',
      confirmLabel: 'Turn off',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await apiFetch<void>('/calendar/link', { method: 'DELETE' });
      setLink({ url: null, google_url: null });
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't turn it off", 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!link?.url) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Copy the link by selecting it', 'info');
    }
  };

  if (failed) return (
    <SettingRow id="settings-calendar" title="Calendar link" note="Can't reach the server"><Button variant="secondary" size="sm" onClick={reload}>Try again</Button></SettingRow>
  );
  if (!link) return <SettingRow id="settings-calendar" title="Calendar link"><Spinner /></SettingRow>;
  if (!link.url) return (
    <SettingRow id="settings-calendar" title="Calendar link" note="Exam dates, classes and reminders in Google, Apple or Outlook">
      <Button variant="secondary" size="sm" onClick={() => void make(false)} isLoading={busy}>Make link</Button>
    </SettingRow>
  );

  return (
    <div id="settings-calendar" className="scroll-mt-6 pb-3">
      <SettingRow title="Calendar link" note="Anyone with it can see your exam dates, classes and reminders">
        <Button variant="secondary" size="sm" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</Button>
        <RowMenu label="More for the calendar link" className="-mr-2" items={[
          { label: 'Replace link', disabled: busy, onSelect: () => void make(true) },
          { label: 'Turn off link', danger: true, disabled: busy, onSelect: () => void turnOff() },
        ]} />
      </SettingRow>
      <p className="select-all rounded-item bg-wash px-3.5 py-2 text-[15px] text-muted [overflow-wrap:anywhere]">{link.url}</p>
      {link.google_url && (
        <a href={link.google_url} target="_blank" rel="noopener noreferrer"
          className="-ml-3.5 mt-1 inline-flex h-[var(--control-sm)] items-center gap-2 rounded-full px-3.5 text-[15px] font-medium text-muted transition-colors hover:bg-wash hover:text-ink">
          Add to Google Calendar<ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </a>
      )}
    </div>
  );
};
