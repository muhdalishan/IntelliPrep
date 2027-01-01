import { useCallback, useEffect, useState } from 'react';
import { notify } from '../../components/Feedback';
import { SUBJECTS_CHANGED } from '../../hooks/useAllSubjects';
import { isAccountSubjectId, lastAccountSubjects, listAccountSubjects, setExamDate as saveExamDate, toSubject } from '../../services/workspaceService';
import { Subject } from '../../types';

export type WorkspaceSubject = Subject & { owned?: boolean };

const readLocal = (): Subject[] => {
  try { return JSON.parse(localStorage.getItem('prep_subjects') || '[]'); } catch { return []; }
};

/** The open subject, from this browser or from the account (including ones shared by a group). */
export const useSubject = (id: string) => {
  const onAccount = isAccountSubjectId(id);
  const [local, setLocal] = useState(() => readLocal().find(s => s.id === id));
  const [remote, setRemote] = useState<WorkspaceSubject | undefined>(() => {
    const known = lastAccountSubjects()?.find(s => s.id === id);
    return known && toSubject(known);
  });
  const [state, setState] = useState<'loading' | 'done' | 'failed'>('loading');
  const inBrowser = Boolean(local);

  const load = useCallback(() => {
    const mine = readLocal().find(s => s.id === id);
    setLocal(mine);
    if (mine || !onAccount) { setState('done'); return; }
    listAccountSubjects()
      .then(list => {
        const found = list.find(s => s.id === id);
        setRemote(found && toSubject(found));
        setState('done');
      })
      .catch(() => setState('failed'));
  }, [id, onAccount]);

  // Ollie can change the exam date while the subject is open.
  useEffect(() => {
    load();
    window.addEventListener(SUBJECTS_CHANGED, load);
    return () => window.removeEventListener(SUBJECTS_CHANGED, load);
  }, [load]);

  const updateLocal = (changes: Partial<Subject>) => {
    localStorage.setItem('prep_subjects', JSON.stringify(readLocal().map(s => (s.id === id ? { ...s, ...changes } : s))));
    window.dispatchEvent(new Event(SUBJECTS_CHANGED));
  };

  const subject: WorkspaceSubject | undefined = local ?? remote;

  const setExamDate = async (date: string) => {
    if (onAccount) {
      try { await saveExamDate(id, date || null); }
      catch (error) { notify(`Couldn't save the exam date. ${error instanceof Error ? error.message : ''}`, 'error'); return; }
    }
    if (inBrowser) updateLocal({ examDate: date || undefined });
    else window.dispatchEvent(new Event(SUBJECTS_CHANGED));
  };

  return {
    subject,
    onAccount,
    status: subject ? 'ready' as const : state === 'done' ? 'missing' as const : state,
    retry: () => { setState('loading'); load(); },
    setExamDate: subject?.owned === false ? undefined : setExamDate,
    /** Class times can only be changed for subjects kept in this browser. */
    setSchedule: inBrowser ? (schedule: Subject['schedule']) => updateLocal({ schedule }) : undefined,
  };
};
