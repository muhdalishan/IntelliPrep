import React, { useState } from 'react';
import { Button, cn, Input, Row } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import type { NotificationPreferences } from '../../services/reminderService';
import { FIELD_ROW } from './SettingsSection';
import type { Preferences } from './usePreferences';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Whether most of an hour falls inside the quiet time, which may run past midnight. */
const isQuiet = (hour: number, start: string, end: string) => {
  if (!start || !end) return false;
  const [from, until, middle] = [minutes(start), minutes(end), hour * 60 + 30];
  return from <= until ? middle >= from && middle < until : middle >= from || middle < until;
};

export const QuietHours: React.FC<{ prefs: NotificationPreferences; save: Preferences['save'] }> = ({ prefs, save }) => {
  const savedStart = prefs.quiet_hours_start?.slice(0, 5) ?? '';
  const savedEnd = prefs.quiet_hours_end?.slice(0, 5) ?? '';
  const [start, setStart] = useState(savedStart);
  const [end, setEnd] = useState(savedEnd);
  const [busy, setBusy] = useState(false);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const unchanged = start === savedStart && end === savedEnd;
  // Saved in another timezone: offer Save again, so the hours follow the student here.
  const canTurnOff = unchanged && Boolean(savedStart && savedEnd) && prefs.timezone === timezone;

  const store = async (from: string, until: string) => {
    setBusy(true);
    const updated = await save({ quiet_hours_start: from || null, quiet_hours_end: until || null, timezone }, "Couldn't save quiet hours");
    setBusy(false);
    if (!updated) return;
    setStart(from);
    setEnd(until);
    notify(from && until ? `Quiet from ${from} to ${until}` : 'Quiet hours off', 'success');
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void (canTurnOff ? store('', '') : store(start, end));
  };

  return (
    <div className="border-t border-line pb-4">
      <Row className={FIELD_ROW} title="Quiet hours" note="Reminders outside the app wait until these end">
        <form onSubmit={submit} className="flex w-full flex-wrap items-center gap-2">
          <Input type="time" aria-label="Quiet from" value={start} onChange={e => setStart(e.target.value)} className="w-auto flex-1 px-4 sm:w-[150px] sm:flex-none" />
          <span className="text-muted">to</span>
          <Input type="time" aria-label="Quiet until" value={end} onChange={e => setEnd(e.target.value)} className="w-auto flex-1 px-4 sm:w-[150px] sm:flex-none" />
          <Button type="submit" variant="secondary" isLoading={busy} disabled={unchanged && !savedStart && !savedEnd} className="max-sm:w-full">{canTurnOff ? 'Turn off' : 'Save'}</Button>
        </form>
      </Row>
      <div role="img" aria-label={start && end ? `Quiet from ${start} to ${end}` : 'No quiet hours'} className="flex justify-between rounded-full bg-tube p-2 lg:px-3 lg:py-2.5">
        {HOURS.map(hour => (
          <span key={hour} className={cn('h-[9px] w-[9px] rounded-full transition-[background-color,box-shadow] duration-200 sm:h-4 sm:w-4 lg:h-6 lg:w-6', isQuiet(hour, start, end) ? 'shadow-[inset_0_0_0_2px_rgb(var(--hollow))] lg:shadow-[inset_0_0_0_3px_rgb(var(--hollow))]' : 'bg-done')} />
        ))}
      </div>
      <div aria-hidden="true" className="grid grid-cols-4 px-2 pt-2 text-[14px] text-muted lg:px-3 lg:text-[15px]"><span>Midnight</span><span>6:00</span><span>Noon</span><span>18:00</span></div>
    </div>
  );
};
