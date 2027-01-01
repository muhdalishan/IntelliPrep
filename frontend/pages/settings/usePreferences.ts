import { useCallback, useEffect, useState } from 'react';
import { getPreferences, lastPreferences, NotificationPreferences, updatePreferences } from '../../services/reminderService';
import { notify } from '../../components/Feedback';
import { problem } from './SettingsSection';

export interface Preferences {
  /** Null while loading, and when the server can't be reached. */
  prefs: NotificationPreferences | null;
  failed: boolean;
  reload: () => Promise<void>;
  /** Saves a change and returns what the server kept, or null when it failed (the student is told). */
  save: (changes: Parameters<typeof updatePreferences>[0], failure: string) => Promise<NotificationPreferences | null>;
}

export const usePreferences = (): Preferences => {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(() => lastPreferences() ?? null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    setFailed(false);
    try {
      setPrefs(await getPreferences());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const save: Preferences['save'] = async (changes, failure) => {
    try {
      const updated = await updatePreferences(changes);
      setPrefs(updated);
      return updated;
    } catch (error) {
      notify(problem(error, failure), 'error');
      return null;
    }
  };
  return { prefs, failed, reload, save };
};
