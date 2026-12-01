import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { Button } from './UIComponents';
import { confirmAction, notify } from './Feedback';

// The private calendar link: exam dates, classes and reminders in Google Calendar, Apple Calendar
// or Outlook. Anyone with the link can see those, so it can be replaced or turned off.

interface Link {
  url: string | null;
  google_url: string | null;
}

export const CalendarLink: React.FC = () => {
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    apiFetch<Link>('/calendar/link').then(setLink).catch(() => setError(true));
  }, []);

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
      setLink(await apiFetch<Link>('/calendar/link', { method: 'POST' }));
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't make the link.", 'error');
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
      notify(e instanceof Error ? e.message : "Couldn't turn it off.", 'error');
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
      notify('Copy the link by selecting it.', 'info');
    }
  };

  if (error) return <p className="text-xs text-slate-500">Can't reach the server.</p>;
  if (!link) return <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking…</p>;

  if (!link.url) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-slate-600 dark:text-slate-300">
          See your exam dates, classes and reminders in Google Calendar, Apple Calendar or Outlook. They update by themselves.
        </p>
        <Button size="sm" onClick={() => make(false)} disabled={busy} className="shrink-0">
          {busy ? 'Making…' : 'Make my calendar link'}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <a
          href={link.google_url ?? '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gray-900 px-3 text-[13px] font-medium text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Add to Google Calendar
        </a>
        <button onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-white/[.04]">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <p className="break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 dark:bg-white/[.03] dark:text-slate-400">{link.url}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        For Apple Calendar or Outlook, copy the link and add it as a calendar “from URL” (subscribe). Google refreshes it every few hours.
        Anyone with this link can see your exam dates, classes and reminders.
      </p>
      <div className="flex gap-3 text-xs">
        <button onClick={() => make(true)} disabled={busy} className="font-medium text-slate-600 underline-offset-2 hover:underline disabled:opacity-50 dark:text-slate-300">Replace link</button>
        <button onClick={turnOff} disabled={busy} className="font-medium text-red-600 underline-offset-2 hover:underline disabled:opacity-50 dark:text-red-400">Turn off</button>
      </div>
    </div>
  );
};
