import React, { useState } from 'react';
import { Button, Input } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import type { NotificationPreferences } from '../../services/reminderService';
import { SettingRow } from './SettingsSection';
import type { Preferences } from './usePreferences';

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
    <SettingRow title="Quiet hours" note="Reminders outside the app wait until these end">
      <form onSubmit={submit} className="flex min-w-0 flex-wrap items-center gap-2">
        <Input type="time" aria-label="Quiet from" value={start} onChange={e => setStart(e.target.value)} className="w-[136px] px-3" />
        <span className="text-muted">to</span>
        <Input type="time" aria-label="Quiet until" value={end} onChange={e => setEnd(e.target.value)} className="w-[136px] px-3" />
        {!(unchanged && !savedStart && !savedEnd) && <Button type="submit" variant={canTurnOff ? 'ghost' : 'secondary'} size="sm" isLoading={busy} className="max-sm:-ml-3.5">{canTurnOff ? 'Turn off' : 'Save'}</Button>}
      </form>
    </SettingRow>
  );
};
