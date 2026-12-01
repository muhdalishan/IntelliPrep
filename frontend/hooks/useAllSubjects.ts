import { useEffect, useState } from 'react';
import { listAccountSubjects } from '../services/workspaceService';
import { Subject } from '../types';

// Every subject the student has: ones kept in this browser plus ones on the account (their own and
// ones shared with them through groups). The sidebar and the all-subjects planner use it.

export const SUBJECTS_CHANGED = 'subjects-changed';

export type SubjectSummary = Pick<Subject, 'id' | 'name' | 'color'> & { owned?: boolean };

const readLocal = (): SubjectSummary[] => {
  try { return JSON.parse(localStorage.getItem('prep_subjects') || '[]'); } catch { return []; }
};

export const useAllSubjects = (): SubjectSummary[] => {
  const [local, setLocal] = useState<SubjectSummary[]>(readLocal);
  const [remote, setRemote] = useState<SubjectSummary[]>([]);
  useEffect(() => {
    const load = () => {
      setLocal(readLocal());
      listAccountSubjects()
        .then(list => setRemote(list.map(s => ({ id: s.id, name: s.name, owned: s.owned, color: s.color || (s.owned ? 'bg-primary-500' : 'bg-indigo-500') }))))
        .catch(() => setRemote([]));
    };
    load();
    window.addEventListener(SUBJECTS_CHANGED, load);
    return () => window.removeEventListener(SUBJECTS_CHANGED, load);
  }, []);
  return [...local, ...remote.filter(r => !local.some(l => l.id === r.id))];
};
