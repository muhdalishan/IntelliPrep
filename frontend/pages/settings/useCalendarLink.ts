import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../services/apiClient';
import type { Calendar, CalendarUrls } from '../../components/CalendarLink';

/** The private calendar link, loaded with the page so its state shows before the options are opened. */
export const useCalendarLink = (): Calendar => {
  const [link, setLink] = useState<CalendarUrls | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    setFailed(false);
    apiFetch<CalendarUrls>('/calendar/link').then(setLink).catch(() => setFailed(true));
  }, []);
  useEffect(reload, [reload]);
  return { link, failed, reload, setLink };
};
