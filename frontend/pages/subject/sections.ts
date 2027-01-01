import { BookOpen, ClipboardCheck, LucideIcon, Sparkles } from 'lucide-react';
import { TabType } from '../../types';

export type SubjectTab = TabType | 'studio' | 'papers';

export interface Section {
  id: 'overview' | 'studio' | 'exams';
  label: string;
  icon: LucideIcon;
  tabs: { id: SubjectTab; label: string }[];
}

/**
 * The subject's 3 sections:
 * - Overview: familiar home summary, topics, timetable
 * - Studio: the notes, every tool that makes something from them, and what was made. Asking the notes opens from here
 * - Exams: Mock exams, Past papers, Likely topics, Weak topics
 * Its tasks, reminders and boards are in the planner.
 */
export const SUBJECT_SECTIONS: Section[] = [
  { id: 'overview', label: 'Overview', icon: BookOpen, tabs: [{ id: 'overview', label: 'Overview' }] },
  { id: 'studio', label: 'Studio', icon: Sparkles, tabs: [{ id: 'studio', label: 'Studio' }, { id: 'upload', label: 'Notes' }] },
  {
    id: 'exams',
    label: 'Exams',
    icon: ClipboardCheck,
    tabs: [
      { id: 'exam', label: 'Mock exams' },
      { id: 'papers', label: 'Past papers' },
      { id: 'guess-engine', label: 'Likely topics' },
      { id: 'weak-topics', label: 'Weak topics' },
    ],
  },
];
