import { useEffect, useRef, useState } from 'react';
import { MOCK_SUBJECTS } from '../../constants';
import { confirmAction, notify } from '../../components/Feedback';
import { SUBJECTS_CHANGED } from '../../hooks/useAllSubjects';
import { ApiError } from '../../services/apiClient';
import { realAccounts } from '../../services/authService';
import { deleteAccountSubject, isAccountSubjectId, lastAccountSubjects, listAccountSubjects, saveSubjectToAccount, toSubject } from '../../services/workspaceService';
import { Subject } from '../../types';

/** `owned` and `sharedIn` are only there for subjects read from the account. */
export type DashboardSubject = Subject & { owned?: boolean; sharedIn?: string[] };

const readLocal = (): Subject[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem('prep_subjects') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** The student's subjects: ones kept in this browser plus ones on the account, and how to change them. */
export const useSubjects = () => {
  const [local, setLocal] = useState<Subject[]>(readLocal);
  const [account, setAccount] = useState<DashboardSubject[]>(() => (lastAccountSubjects() ?? []).map(toSubject));
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(() => (lastAccountSubjects() ? 'ready' : 'loading'));
  const migratingRef = useRef(false);
  const movedRef = useRef(new Set<string>());

  useEffect(() => {
    localStorage.setItem('prep_subjects', JSON.stringify(local));
    window.dispatchEvent(new CustomEvent(SUBJECTS_CHANGED));
  }, [local]);

  const load = async (cancelled: () => boolean = () => false) => {
    if (!lastAccountSubjects()) setStatus('loading');
    try {
      const list = await listAccountSubjects();
      if (cancelled()) return;
      setAccount(list.map(toSubject));
      setStatus('ready');
    } catch {
      if (!cancelled()) { setAccount([]); setStatus('failed'); }
      return;
    }
    // Subjects that only reached this browser (the server was down when they were made) move to
    // the account now, with their planner and board, so nothing lives only on this device.
    // Guard against concurrent StrictMode effects or manual retries creating duplicates.
    if (migratingRef.current) return;
    const pending = readLocal().filter(s => !isAccountSubjectId(s.id) && !movedRef.current.has(s.id));
    if (!pending.length) return;
    migratingRef.current = true;
    const moved = new Map<string, string>();
    try {
      for (const subject of pending) {
        try {
          const newId = await saveSubjectToAccount(subject);
          moved.set(subject.id, newId);
          movedRef.current.add(subject.id);
        } catch {
          break;
        }
      }
    } finally {
      migratingRef.current = false;
    }
    // Even when this visit's first load was cancelled: the list must not keep the old ids.
    if (!moved.size) return;
    setLocal(current => current.map(s => (moved.has(s.id) ? { ...s, id: moved.get(s.id)! } : s)));
    notify(`${moved.size === 1 ? 'A subject' : `${moved.size} subjects`} saved only on this device ${moved.size === 1 ? 'is' : 'are'} now on your account`, 'success');
  };

  useEffect(() => {
    let left = false;
    load(() => left);
    return () => { left = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit, with the list as loaded
  }, []);

  /** Saves to the account; without a reachable server the subject stays in this browser. */
  const add = async (subject: Subject): Promise<boolean> => {
    const name = subject.name.trim();
    if (!name) {
      notify('Enter a subject name.', 'error');
      return false;
    }
    const clean = { ...subject, name };
    let added = clean;
    try {
      added = { ...clean, id: await saveSubjectToAccount(clean) };
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        notify(error.message || `Couldn't add ${name}.`, 'error');
        return false;
      }
      if (realAccounts) notify(`Couldn't save ${name} to your account, so it's only on this device for now`, 'error');
    }
    setLocal(current => [...current, added]);
    return true;
  };

  const remove = async (subject: DashboardSubject) => {
    const ok = await confirmAction({
      title: `Delete ${subject.name}?`,
      message: "Its notes, flashcards and quizzes go with it. This can't be undone.",
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    if (isAccountSubjectId(subject.id) && subject.owned !== false) {
      try {
        await deleteAccountSubject(subject.id);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) {
          notify(`Couldn't delete ${subject.name}. Try again.`, 'error');
          return;
        }
      }
    }
    setLocal(current => current.filter(s => s.id !== subject.id));
    setAccount(current => current.filter(s => s.id !== subject.id));
    window.dispatchEvent(new CustomEvent(SUBJECTS_CHANGED));
  };

  const subjects: DashboardSubject[] = [...local, ...account.filter(remote => !local.some(s => s.id === remote.id))];
  return { subjects, status, retry: () => load(), add, remove, addSamples: () => setLocal(MOCK_SUBJECTS) };
};
