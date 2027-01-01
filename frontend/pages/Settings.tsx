import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { AppSection } from './settings/AppSection';
import { RemindersSection } from './settings/RemindersSection';
import { usePreferences } from './settings/usePreferences';

export const Settings: React.FC = () => {
  const { hash } = useLocation();
  const preferences = usePreferences();
  const settled = Boolean(preferences.prefs) || preferences.failed;
  // A link such as /settings#settings-calendar lands on that setting, opening the options around it.
  // Scrolls again once the reminder rows above it have loaded and pushed it down.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); }, [hash, settled]);

  return (
    <AppShell title="Settings" bodyClassName="mx-auto max-w-[640px]">
      <AppSection />
      <RemindersSection preferences={preferences} openMore={hash === '#settings-calendar'} />
    </AppShell>
  );
};
