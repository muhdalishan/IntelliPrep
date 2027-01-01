import { useEffect, useMemo, useState } from 'react';
import { AccountSubject, lastAccountSubjects, listAccountSubjects } from '../services/workspaceService';
import { Subject } from '../types';

// Every subject the student has: ones kept in this browser plus ones on the account (their own and
// ones shared with them through groups). The sidebar and the all-subjects planner use it.

export const SUBJECTS_CHANGED = 'subjects-changed';

export type SubjectSummary = Pick<Subject, 'id' | 'name' | 'color'> & { owned?: boolean; /** Names of the study groups that can see it. */ sharedIn?: string[] };

const readLocal = (): SubjectSummary[] => {
  try { return JSON.parse(localStorage.getItem('prep_subjects') || '[]'); } catch { return []; }
};

/** `ready` is false until the account's subjects have been asked for once. */
const summary = (list: AccountSubject[]): SubjectSummary[] =>
  list.map(s => ({ id: s.id, name: s.name, owned: s.owned, sharedIn: s.shared_in, color: s.color || (s.owned ? 'bg-primary-500' : 'bg-indigo-500') }));

export const useAllSubjects = (): { subjects: SubjectSummary[]; ready: boolean } => {
  const [local, setLocal] = useState<SubjectSummary[]>(readLocal);
  const [remote, setRemote] = useState<SubjectSummary[]>(() => summary(lastAccountSubjects() ?? []));
  const [ready, setReady] = useState(() => lastAccountSubjects() !== undefined);
  useEffect(() => {
    const load = () => {
      setLocal(readLocal());
      listAccountSubjects()
        .then(list => setRemote(summary(list)))
        .catch(() => setRemote([]))
        .finally(() => setReady(true));
    };
    load();
    window.addEventListener(SUBJECTS_CHANGED, load);
    return () => window.removeEventListener(SUBJECTS_CHANGED, load);
  }, []);
  const subjects = useMemo(() => [...local, ...remote.filter(r => !local.some(l => l.id === r.id))], [local, remote]);
  return { subjects, ready };
};
