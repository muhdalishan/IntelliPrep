import { BookOpen, CalendarCheck, ClipboardCheck, FileText, LucideIcon, Sparkles } from 'lucide-react';
import { TabType } from '../../types';

export type SubjectTab = TabType | 'studio' | 'papers';

export interface Section {
  id: 'overview' | 'notes' | 'studio' | 'exams' | 'plan';
  label: string;
  icon: LucideIcon;
  tabs: { id: SubjectTab; label: string }[];
}

/**
 * The subject's 5 clean, full-width sections:
 * - Overview: familiar home summary, topics, timetable
 * - Notes: pure course uploads/sources + cited Ask your notes ONLY
 * - Studio: unified AI learning lab (Summary, Flashcards, Practice Quiz, Mind Map, Diagram, Videos) + Library
 * - Exams: Mock exams, Past papers, Likely topics, Weak topics
 * - Plan: Tasks, Reminders, Board (always accessible)
 */
export const SUBJECT_SECTIONS: Section[] = [
  { id: 'overview', label: 'Overview', icon: BookOpen, tabs: [{ id: 'overview', label: 'Overview' }] },
  { id: 'notes', label: 'Notes', icon: FileText, tabs: [{ id: 'upload', label: 'Notes' }] },
  { id: 'studio', label: 'Studio', icon: Sparkles, tabs: [{ id: 'studio', label: 'Studio' }] },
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
  {
    id: 'plan',
    label: 'Plan',
    icon: CalendarCheck,
    tabs: [
      { id: 'kanban', label: 'Tasks' },
      { id: 'reminders', label: 'Reminders' },
      { id: 'moodboard', label: 'Board' },
    ],
  },
];

/** Backwards-compatible helper for any existing importer. */
export const sectionsFor = (_withBoards?: boolean): Section[] => SUBJECT_SECTIONS;
