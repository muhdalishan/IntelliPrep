import { useEffect, useState } from 'react';
import { AccountSubject, lastAccountSubjects, listAccountSubjects } from '../services/workspaceService';
import { getMastery, lastMastery, SubjectMastery } from '../services/masteryService';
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
  /** Topics still to learn that the student can pick from instead, spread over the chapters. */
  choices: string[];
  mastery?: SubjectMastery;
}

const MOST_CHOICES = 8;
const pickedKey = (subjectId: string) => `ip_next_${subjectId}`;

const build = (subject: AccountSubject, mastery?: SubjectMastery): SubjectProgress => {
  const all = mastery?.chapters.flatMap(chapter => chapter.topics) ?? [];
  const learned = (status: string) => status === 'strong' || status === 'good';
  const wanted = mastery?.pathway.find(step => step.topic && all.some(t => t.topic === step.topic))?.topic;
  const ahead = (mastery?.chapters ?? []).map(c => c.topics.filter(t => !learned(t.status)).map(t => t.topic));
  const picked = localStorage.getItem(pickedKey(subject.id));
  const next = (picked && ahead.some(topics => topics.includes(picked)) ? picked : wanted) ?? ahead.flat()[0] ?? null;
  // The first topic of every chapter, then the second of every chapter, so all the notes are in it.
  const spread = [...new Set(ahead.flatMap(topics => topics.map((topic, place) => ({ topic, place }))).sort((a, b) => a.place - b.place).map(t => t.topic))];
  const choices = spread.slice(0, MOST_CHOICES);
  if (next && !choices.includes(next)) choices.unshift(next);
  return {
    id: subject.id,
    name: subject.name,
    examDate: subject.exam_date,
    daysLeft: daysUntil(subject.exam_date ?? undefined),
    readiness: Math.round((mastery?.readiness ?? 0) * 100),
    topics: all.map(t => ({ name: t.topic, state: t.topic === next ? 'next' : learned(t.status) ? 'done' : 'ahead' })),
    next,
    choices,
    mastery,
  };
};

let cache: Record<string, SubjectProgress> | null = null;
/** The server has answered since the page opened; until then `cache` may be from before a refresh. */
let answered = false;
let loading: Promise<void> | null = null;
let timer: number | undefined;
const views = new Set<() => void>();

let from: [AccountSubject[], SubjectMastery[]] | null = null;
const combine = (subjects: AccountSubject[], mastered: SubjectMastery[]) => {
  from = [subjects, mastered];
  cache = Object.fromEntries(subjects.map(s => [s.id, build(s, mastered.find(m => m.subject_id === s.id))]));
};
const recall = () => {
  const [subjects, mastery] = [lastAccountSubjects(), lastMastery()];
  if (!cache && subjects && mastery) combine(subjects, mastery.subjects);
};

const load = () => {
  loading ??= Promise.all([listAccountSubjects(), getMastery().catch(() => ({ subjects: [] as SubjectMastery[] }))])
    .then(([subjects, { subjects: mastered }]) => {
      combine(subjects, mastered);
      answered = true;
      views.forEach(update => update());
    })
    .catch(() => { /* the server is down: keep what we have */ })
    .finally(() => { loading = null; });
  return loading;
};
export const refreshProgress = load;

/** The student would rather study this topic next. Kept until they have learned it. */
export const studyNext = (subjectId: string, topic: string) => {
  localStorage.setItem(pickedKey(subjectId), topic);
  if (from) combine(...from);
  views.forEach(update => update());
};

// Answers, new notes and exam dates all change progress; look again shortly after a save.
const soon = () => { if (!views.size) return; window.clearTimeout(timer); timer = window.setTimeout(load, 1500); };
window.addEventListener(SUBJECTS_CHANGED, soon);
window.addEventListener(API_WRITE_EVENT, soon);

/** `{ready, byId}`; `ready` turns true once the server has answered. */
export const useSubjectProgress = () => {
  const [, tick] = useState(() => { recall(); return 0; });
  useEffect(() => {
    const update = () => tick(n => n + 1);
    views.add(update);
    if (!answered) load();
    return () => { views.delete(update); };
  }, []);
  return { ready: cache !== null, byId: cache ?? {} };
};
