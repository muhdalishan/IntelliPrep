import { useEffect, useState } from 'react';
import { AccountSubject, listAccountSubjects } from '../services/workspaceService';
import { getMastery, SubjectMastery } from '../services/masteryService';
import { daysUntil } from '../services/studyStore';
import { API_WRITE_EVENT } from '../services/apiClient';
import { SUBJECTS_CHANGED } from './useAllSubjects';
import type { TubeTopic } from '../components/Tube';

// How far along each account subject is: its topics in order (for the tube), readiness and exam
// date. One shared copy, so the sidebar and the page don't each ask the server.

export interface SubjectProgress {
  id: string;
  name: string;
  examDate: string | null;
  daysLeft: number | null;
  /** 0 to 100. */
  readiness: number;
  topics: TubeTopic[];
  /** The topic to do now, if there is one. */
  next: string | null;
  mastery?: SubjectMastery;
}

const build = (subject: AccountSubject, mastery?: SubjectMastery): SubjectProgress => {
  const all = mastery?.chapters.flatMap(chapter => chapter.topics) ?? [];
  const learned = (status: string) => status === 'strong' || status === 'good';
  const wanted = mastery?.pathway.find(step => step.topic && all.some(t => t.topic === step.topic))?.topic;
  const next = wanted ?? all.find(t => !learned(t.status))?.topic ?? null;
  return {
    id: subject.id,
    name: subject.name,
    examDate: subject.exam_date,
    daysLeft: daysUntil(subject.exam_date ?? undefined),
    readiness: Math.round((mastery?.readiness ?? 0) * 100),
    topics: all.map(t => ({ name: t.topic, state: t.topic === next ? 'next' : learned(t.status) ? 'done' : 'ahead' })),
    next,
    mastery,
  };
};

let cache: Record<string, SubjectProgress> | null = null;
let loading: Promise<void> | null = null;
let timer: number | undefined;
const views = new Set<() => void>();

const load = () => {
  loading ??= Promise.all([listAccountSubjects(), getMastery().catch(() => ({ subjects: [] as SubjectMastery[] }))])
    .then(([subjects, { subjects: mastered }]) => {
      cache = Object.fromEntries(subjects.map(s => [s.id, build(s, mastered.find(m => m.subject_id === s.id))]));
      views.forEach(update => update());
    })
    .catch(() => { /* the server is down: keep what we have */ })
    .finally(() => { loading = null; });
  return loading;
};
// Answers, new notes and exam dates all change progress; look again shortly after a save.
const soon = () => { if (!views.size) return; window.clearTimeout(timer); timer = window.setTimeout(load, 1500); };
window.addEventListener(SUBJECTS_CHANGED, soon);
window.addEventListener(API_WRITE_EVENT, soon);

/** `{ready, byId}`; `ready` turns true once the server has answered. */
export const useSubjectProgress = () => {
  const [, tick] = useState(0);
  useEffect(() => {
    const update = () => tick(n => n + 1);
    views.add(update);
    if (!cache) load();
    return () => { views.delete(update); };
  }, []);
  return { ready: cache !== null, byId: cache ?? {} };
};
