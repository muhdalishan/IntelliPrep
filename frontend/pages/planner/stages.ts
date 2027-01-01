import { KanbanTask } from '../../types';

export type Status = KanbanTask['status'];

export const STAGES: { id: Status; title: string }[] = [
  { id: 'todo', title: 'To study' },
  { id: 'learning', title: 'Learning' },
  { id: 'practiced', title: 'Practised' },
  { id: 'mastered', title: 'Mastered' },
];
