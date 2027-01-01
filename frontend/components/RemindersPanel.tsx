import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RowsSkeleton } from './Skeleton';
import { Plus, Trash2 } from 'lucide-react';
import { Disclosure } from './Disclosure';
import { Button, Card, EmptyState, Field, IconButton, Input, Modal, Row, Select } from './UIComponents';
import { notify } from './Feedback';
import { formatDue, loadItems, saveItems, STORE_EVENT } from '../services/studyStore';
import {
  CHANNEL_LABEL, NotificationPreferences, ReminderChannel, ServerReminder,
  createReminder, deleteReminder, getPreferences, lastPreferences, lastReminders, listReminders,
} from '../services/reminderService';

const ALL_CHANNELS: ReminderChannel[] = ['app', 'telegram', 'email', 'whatsapp', 'sms'];

const ReminderNote: React.FC<{ reminder: ServerReminder; withSubject: boolean }> = ({ reminder: r, withSubject }) => (
  <>
    {[withSubject && r.subject_name, formatDue(r.due_at), r.channel === 'app' ? 'in the app' : CHANNEL_LABEL[r.channel], r.source === 'nova' && 'set by Ollie'].filter(Boolean).join(', ')}
    {r.status === 'failed' && <span className="block text-danger">Not delivered{r.last_error ? `, ${r.last_error}` : ''}</span>}
    {r.status === 'pending' && r.attempts > 0 && <span className="block text-ink">Trying again{r.last_error ? `, ${r.last_error}` : ''}</span>}
  </>
);

/**
 * Reminders for one subject, or for all of them when given `subjects` instead. They are kept on the server so they're delivered at the right time through
 * the chosen channel, even when IntelliPrep is closed.
 */
export const RemindersPanel: React.FC<{ subjectKey?: string; subjectName?: string; subjects?: { id: string; name: string }[] }> = ({ subjectKey, subjectName, subjects }) => {
  const [reminders, setReminders] = useState<ServerReminder[]>(() => lastReminders(subjectKey) ?? []);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(() => lastPreferences() ?? null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(() => !lastReminders(subjectKey));
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const migratingRef = useRef(false);
  const migratedKeysRef = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    try {
      setReminders(await listReminders(subjectKey));
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [subjectKey]);

  // Reminders made in this browser before they moved to the server are moved over once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const nextPrefs = await getPreferences();
        if (cancelled) return;
        setPrefs(nextPrefs);
        if (subjectKey && !migratingRef.current && !migratedKeysRef.current.has(subjectKey)) {
          const local = loadItems('reminders', subjectKey).filter(r => !r.fired && r.date.includes('T') && new Date(r.date).getTime() > Date.now());
          if (local.length) {
            migratingRef.current = true;
            migratedKeysRef.current.add(subjectKey);
            try {
              const remaining = [...loadItems('reminders', subjectKey)];
              for (const r of local) {
                await createReminder({ message: r.message, when: r.date, subjectKey, subjectName });
                const idx = remaining.findIndex(item => item.id === r.id);
                if (idx >= 0) {
                  remaining.splice(idx, 1);
                  saveItems('reminders', subjectKey, remaining);
                }
              }
            } catch (error) {
              migratedKeysRef.current.delete(subjectKey);
              throw error;
            } finally {
              migratingRef.current = false;
            }
          }
        }
      } catch {
        if (!cancelled) setOffline(true);
      }
      if (!cancelled) refresh();
    })();
    return () => { cancelled = true; };
  }, [subjectKey, subjectName, refresh]);

  // Ollie sets reminders too; show them as soon as it does.
  useEffect(() => {
    const onChange = (event: Event) => {
      const { kind } = (event as CustomEvent<{ kind: string }>).detail;
      if (kind === 'reminders') refresh();
    };
    window.addEventListener(STORE_EVENT, onChange);
    return () => window.removeEventListener(STORE_EVENT, onChange);
  }, [refresh]);

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const message = (form.elements.namedItem('message') as HTMLInputElement).value.trim();
    const when = (form.elements.namedItem('dueDate') as HTMLInputElement).value;
    const channel = (form.elements.namedItem('channel') as HTMLSelectElement).value as ReminderChannel;
    const about = subjects?.find(s => s.id === (form.elements.namedItem('subject') as HTMLSelectElement | null)?.value);
    if (!message || !when) return;
    setSaving(true);
    try {
      await createReminder({ message, when, channel, subjectKey: subjectKey ?? about?.id, subjectName: subjectName ?? about?.name });
      setAdding(false);
      notify('Reminder set', 'success');
      refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't set the reminder.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteReminder(id);
      setReminders(current => current.filter(r => r.id !== id));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't delete the reminder.", 'error');
    }
  };

  const available = prefs?.channels_available ?? ['app'];
  const configuredChannels = ALL_CHANNELS.filter(c => available.includes(c));
  const channelState = (c: ReminderChannel) => {
    if (c === 'telegram' && !prefs?.telegram_linked) return 'connect it in Settings';
    if (c === 'push' && !prefs?.push_devices) return 'turn it on in Settings';
    if ((c === 'sms' || c === 'whatsapp') && !prefs?.phone) return 'add your phone in Settings';
    return null;
  };

  const sent = reminders.filter(r => r.status === 'sent');
  const current = reminders.filter(r => r.status !== 'sent');
  const rows = (list: ServerReminder[]) => list.map(r => (
    <Row key={r.id} className="flex-nowrap gap-x-2 py-3" title={<span className="[overflow-wrap:anywhere]">{r.message}</span>} note={<ReminderNote reminder={r} withSubject={!subjectKey} />}>
      <IconButton icon={Trash2} size="sm" className="-mr-2" label={`Delete reminder: ${r.message}`} onClick={() => remove(r.id)} />
    </Row>
  ));
  const newReminder = <Button icon={Plus} onClick={() => setAdding(true)}>New reminder</Button>;

  return (
    <>
      {loading ? <Card><RowsSkeleton label="Loading reminders" /></Card>
        : offline ? <Card><EmptyState pose="oops" title="Couldn't load your reminders" note="Check your connection and try again" action={<Button variant="secondary" onClick={refresh}>Try again</Button>} /></Card>
        : !reminders.length ? <Card><EmptyState pose="asleep" title={subjectKey ? 'No reminders for this subject yet' : 'No reminders yet'} note="Set one here, or ask Ollie to" action={newReminder} /></Card>
        : <>
          <div className="mb-4">{newReminder}</div>
          <Card className="py-2 lg:py-2">
            {current.length ? rows(current) : <p className="py-3 text-muted">Nothing coming up</p>}
            {sent.length > 0 && <Disclosure label={`Sent (${sent.length})`} className="border-t border-line">{rows(sent)}</Disclosure>}
          </Card>
        </>}

      {adding && (
        <Modal title="New reminder" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="grid gap-5 pb-3">
            <Field label="What to remind you about"><Input name="message" required maxLength={300} placeholder="Finish the scheduling worksheet" /></Field>
            <Field label="When"><Input name="dueDate" type="datetime-local" required /></Field>
            {subjects && <Field label="Subject">
              <Select name="subject" className="w-full"><option value="">Not about one subject</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            </Field>}
            <Field label="How" hint="In the app only works while IntelliPrep is open">
              <Select name="channel" className="w-full">
                {configuredChannels.map(c => {
                  const why = channelState(c);
                  return <option key={c} value={c} disabled={!!why}>{CHANNEL_LABEL[c]}{why ? ` (${why})` : ''}</option>;
                })}
              </Select>
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button>
              <Button type="submit" isLoading={saving}>Add reminder</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
};
