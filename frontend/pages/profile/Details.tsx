import React, { useEffect, useState } from 'react';
import { Button, cn, Input, SEGMENT } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import { updateProfile, useProfileCache } from '../../services/profileService';
import { problem, SettingRow, SettingsGroup } from '../settings/SettingsSection';

export const Details: React.FC = () => (
  <SettingsGroup id="profile-details" title="Details">
    <NameRow />
    <StudyDaysRow />
  </SettingsGroup>
);

const NameRow: React.FC = () => {
  const saved = useProfileCache().name;
  const [name, setName] = useState(saved);
  const [saving, setSaving] = useState(false);
  // The name comes from the account, so another device's change shows up here.
  useEffect(() => { setName(saved); }, [saved]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ full_name: name.trim() || 'Student' });
      notify('Name saved', 'success');
    } catch (error) {
      notify(problem(error, "Couldn't save your name"), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingRow title="Name" field="profile-name">
      <form onSubmit={save} className="flex min-w-0 items-center gap-2">
        <Input id="profile-name" value={name} onChange={e => setName(e.target.value)} maxLength={60} autoComplete="name" className="w-44 min-w-0 flex-1 sm:w-56" />
        {name.trim() !== saved && <Button type="submit" isLoading={saving}>Save</Button>}
      </form>
    </SettingRow>
  );
};

const StudyDaysRow: React.FC = () => {
  const saved = useProfileCache().goalDays;
  const [goal, setGoal] = useState(saved);
  useEffect(() => { setGoal(saved); }, [saved]);

  const save = async (days: number) => {
    setGoal(days);
    try {
      await updateProfile({ study_goal_days: days });
    } catch (error) {
      setGoal(saved);
      notify(problem(error, "Couldn't save your goal"), 'error');
    }
  };

  return (
    <SettingRow id="profile-goal" title="Study days a week">
      <div role="group" aria-label="Study days a week" className={SEGMENT.bar}>
        {[1, 2, 3, 4, 5, 6, 7].map(n => (
          <button key={n} type="button" aria-label={`${n} day${n === 1 ? '' : 's'} a week`} aria-pressed={n === goal} onClick={() => void save(n)}
            className={cn(SEGMENT.item, 'w-10 px-0 tabular-nums lg:w-8', n === goal ? SEGMENT.on : SEGMENT.off)}>{n}</button>
        ))}
      </div>
    </SettingRow>
  );
};
