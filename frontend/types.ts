export interface Subject {
  id: string;
  name: string;
  teacher: string;
  attendance: number;
  credits: number;
  progress: number;
  color: string;
  nextClass?: string;
  examDate?: string; // ISO date of the next paper
  schedule?: { day: string; time: string; room: string; type: string }[];
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  mastered: boolean;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  topic?: string;
}

export interface QuizResult {
  score: number;
  total: number;
  date: string;
}

export interface KanbanTask {
  id: string;
  title: string;
  status: 'todo' | 'learning' | 'practiced' | 'mastered';
  tags?: TaskTag[];
}

export type TagColor = 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'violet' | 'pink' | 'grey';
export interface TaskTag { name: string; color: TagColor }

export interface StickyNote {
  id: string;
  x: number;
  y: number;
  content: string;
  color: string;
  /** Size in px; 176 when not set. */
  w?: number;
  h?: number;
}

export interface Reminder {
  id: string;
  message: string;
  date: string;
  platform: 'app' | 'telegram' | 'email';
  fired?: boolean; // already shown as a notification
}


/** Subject workspace tabs. Legacy ids remain so old URLs and redirects stay type-safe. */
export type TabType =
  | 'overview'
  | 'upload'
  | 'mindmap'
  | 'summary'
  | 'diagrams'
  | 'flashcards'
  | 'quiz'
  | 'exam'
  | 'guess-engine'
  | 'weak-topics'
  /** @deprecated Redirects to /groups */
  | 'studyroom'
  /** @deprecated Rendered inline in exam headers/overview */
  | 'timetable';
