import React, { useState } from 'react';
import { ASSISTANT, assistantName, saveAssistantName } from '../../services/assistantName';
import { cn, Input, SEGMENT, Switch } from '../../components/UIComponents';
import { setShowBoards, useShowBoards } from '../../services/boardsPreference';
import { Theme, useTheme } from '../../services/theme';
import { SettingRow, SettingsGroup } from './SettingsSection';

const THEMES: { id: Theme; label: string }[] = [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

export const AppSection: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const showBoards = useShowBoards();
  return (
    <SettingsGroup id="settings-appearance" title="App">
      <SettingRow title="Theme">
        <div role="group" aria-label="Theme" className={SEGMENT.bar}>
          {THEMES.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)} className={cn(SEGMENT.item, theme === id ? SEGMENT.on : SEGMENT.off)}>{label}</button>
          ))}
        </div>
      </SettingRow>
      <AssistantNameRow />
      <SettingRow title="Boards in the planner">
        <Switch checked={showBoards} onChange={setShowBoards} label="Show Boards in the planner" />
      </SettingRow>
    </SettingsGroup>
  );
};

const AssistantNameRow: React.FC = () => {
  const [name, setName] = useState(assistantName);

  const save = () => {
    const called = name.trim() || ASSISTANT;
    setName(called);
    saveAssistantName(called);
    // An open Ollie reads its name again.
    window.dispatchEvent(new Event('nova-settings'));
  };

  return (
    <SettingRow id="settings-nova" title="Assistant name" field="settings-nova-name">
      <Input id="settings-nova-name" value={name} maxLength={20} className="w-36 sm:w-56"
        onChange={e => setName(e.target.value.replace(/[^a-zA-Z ]/g, ''))}
        onBlur={save} onKeyDown={e => { if (e.key === 'Enter') save(); }} />
    </SettingRow>
  );
};
