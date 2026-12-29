import React, { useEffect } from 'react';
import { AppShell } from '../components/AppShell';
import { CalendarLink } from '../components/CalendarLink';
import { syncProfile } from '../services/profileService';
import { AccountSection } from './settings/AccountSection';
import { AppearanceSection } from './settings/AppearanceSection';
import { GoalSection } from './settings/GoalSection';
import { NotificationsSection } from './settings/NotificationsSection';
import { NovaSection } from './settings/NovaSection';
import { ProfileSection } from './settings/ProfileSection';
import { SettingsNav, useSectionJump } from './settings/SettingsNav';
import { SettingsSection } from './settings/SettingsSection';
import { usePreferences } from './settings/usePreferences';

export const Settings: React.FC = () => {
  const { current, jump } = useSectionJump();
  const preferences = usePreferences();
  useEffect(() => { void syncProfile(); }, []);

  return (
    <AppShell title="Settings">
      <SettingsNav current={current} onJump={jump} />
      <ProfileSection email={localStorage.getItem('userEmail') || preferences.prefs?.email || ''} />
      <GoalSection />
      <AppearanceSection />
      <NovaSection />
      <NotificationsSection preferences={preferences} />
      <SettingsSection id="calendar" note="Your exam dates, classes and reminders, in the calendar you already use">
        <CalendarLink />
      </SettingsSection>
      <AccountSection />
    </AppShell>
  );
};
