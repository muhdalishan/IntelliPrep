import { BookOpen, CalendarCheck, FileText, Layers, LucideIcon, PencilLine, Target } from 'lucide-react';
import { TabType } from '../../types';

export interface Section { id: string; label: string; icon: LucideIcon; tabs: { id: TabType; label: string; /** Reached from inside another tab, so it has no tab of its own. */ within?: TabType }[] }

/** A subject's sections; the ones with several screens show them as tabs. Boards are optional. */
export const sectionsFor = (withBoards: boolean): Section[] => [
  { id: 'overview', label: 'Overview', icon: BookOpen, tabs: [{ id: 'overview', label: 'Overview' }] },
  { id: 'notes', label: 'Notes', icon: FileText, tabs: [{ id: 'upload', label: 'Documents' }, { id: 'mindmap', label: 'Mind map' }, { id: 'summary', label: 'Summaries' }, { id: 'diagrams', label: 'Diagrams' }] },
  { id: 'flashcards', label: 'Flashcards', icon: Layers, tabs: [{ id: 'flashcards', label: 'Flashcards' }] },
  { id: 'practice', label: 'Practice', icon: PencilLine, tabs: [{ id: 'quiz', label: 'Practise' }, { id: 'exam', label: 'Timed exam', within: 'quiz' }, { id: 'weak-topics', label: 'Weak topics' }] },
  { id: 'predictions', label: 'Predictions', icon: Target, tabs: [{ id: 'guess-engine', label: 'Predictions' }] },
  { id: 'plan', label: 'Plan', icon: CalendarCheck, tabs: [{ id: 'kanban', label: 'Tasks' }, { id: 'reminders', label: 'Reminders' }, ...(withBoards ? [{ id: 'moodboard' as const, label: 'Board' }] : [])] },
];
