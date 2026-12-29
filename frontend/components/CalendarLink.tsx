import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { Button, Row, Spinner } from './UIComponents';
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

  const load = () => {
    setError(false);
    apiFetch<Link>('/calendar/link').then(setLink).catch(() => setError(true));
  };
  useEffect(load, []);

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

  if (error) {
    return (
      <Row className="py-0" title="Can't reach the server" note="Your calendar link will show here once it answers">
        <Button variant="secondary" onClick={load}>Try again</Button>
      </Row>
    );
  }
  if (!link) return <p role="status" className="flex h-12 items-center gap-3 text-muted"><Spinner />Checking for your link</p>;

  if (!link.url) {
    return (
      <Row className="py-0" title="Calendar link" note="Works with Google Calendar, Apple Calendar and Outlook, and updates by itself">
        <Button onClick={() => make(false)} isLoading={busy}>{busy ? 'Making…' : 'Make my calendar link'}</Button>
      </Row>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <a href={link.google_url ?? '#'} target="_blank" rel="noopener noreferrer"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-btn px-5 font-medium text-btntext transition-opacity duration-150 hover:opacity-90 max-sm:w-full">
          Add to Google Calendar<ExternalLink className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </a>
        <Button variant="secondary" className="max-sm:w-full" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</Button>
      </div>
      <p className="select-all rounded-[24px] bg-field px-5 py-3 [overflow-wrap:anywhere]">{link.url}</p>
      <p className="max-w-[40em] text-muted">
        For Apple Calendar or Outlook, copy the link and subscribe from URL. Google refreshes it every few hours.
        Anyone with this link can see your exam dates, classes and reminders.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => make(true)} disabled={busy}>Replace link</Button>
        <Button variant="danger" onClick={turnOff} disabled={busy}>Turn off</Button>
      </div>
    </div>
  );
};
