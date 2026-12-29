import React from 'react';
import { cn, Row, Switch } from '../../components/UIComponents';
import { setShowBoards, useShowBoards } from '../../services/boardsPreference';
import { Theme, useTheme } from '../../services/theme';
import { SettingsSection, SIDE_ROW } from './SettingsSection';
import { ThemePreview } from './ThemePreview';

const THEMES: { id: Theme; label: string }[] = [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

export const AppearanceSection: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const showBoards = useShowBoards();
  return (
    <SettingsSection id="appearance" note="Light for the day, dark for late nights" className="pb-2 lg:pb-3">
      <div role="group" aria-label="Theme" className="mb-5 grid grid-cols-2 gap-3 lg:gap-5">
        {THEMES.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}
            className={cn('rounded-[28px] p-2 text-left transition-shadow duration-150', theme === id ? 'shadow-[inset_0_0_0_4px_rgb(var(--here))]' : 'shadow-[inset_0_0_0_2px_rgb(var(--line))] hover:shadow-[inset_0_0_0_2px_rgb(var(--hollow))]')}>
            <ThemePreview theme={id} />
            <span className="block px-3 pb-2 pt-3 font-medium">{label}</span>
          </button>
        ))}
      </div>
      <Row className={cn(SIDE_ROW, 'first:border-t')} title="Boards in subjects" note="Sticky notes and drawing canvases, under Plan. Off by default unless you're in a study group">
        <Switch checked={showBoards} onChange={setShowBoards} label="Show Boards in subjects" />
      </Row>
    </SettingsSection>
  );
};
