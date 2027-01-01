import { AssistantAction, AssistantSuggestion, AssistantTurn, loadSubjects } from '../../services/assistantService';
import { formatDue } from '../../services/studyStore';

// Ollie's messages, and the words for what it did or offers to do.

const SECTION_NAMES: Record<string, string> = {
  dashboard: 'your dashboard', overview: 'Overview', upload: 'Notes', studio: 'Studio', summary: 'Summaries', flashcards: 'Flashcards',
  quiz: 'Quiz', exam: 'Mock exams', exams: 'Mock exams', mindmap: 'Mind map', progress: 'Progress', 'weak-topics': 'Weak Topics', 'guess-engine': 'Likely topics', studyroom: 'Study groups',
  kanban: 'Planner', moodboard: 'Boards', reminders: 'Reminders',
};

export type ReceiptKind = 'note' | 'reminder' | 'task' | 'open' | 'exam' | 'warning' | 'source';
export interface Receipt { kind: ReceiptKind; text: string; /** For sources: the sentence the answer came from. */ quote?: string }
export interface Offer extends AssistantSuggestion { id: string; status: 'open' | 'added' | 'dismissed' | 'failed' }

export interface Message extends AssistantTurn {
  id: string;
  receipts?: Receipt[];
  /** No answer came; the text says why. */
  failed?: boolean;
  offers?: Offer[];
  followUps?: string[];
}

const STORE_KEY = 'nova_chat';
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const loadChat = (): Message[] => {
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]'); } catch { return []; }
};

export const saveChat = (messages: Message[]) => {
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-40))); } catch { /* storage full */ }
};

const subjectNames = (accountNames: Record<string, string>) =>
  ({ ...accountNames, ...Object.fromEntries(loadSubjects().map(s => [s.id, s.name])) });

export const describeAction = (action: AssistantAction, currentSubjectId: string | null, accountNames: Record<string, string>): Receipt => {
  const names = subjectNames(accountNames);
  const sid = action.subject_id ?? currentSubjectId;
  const subject = sid ? names[sid] ?? 'this subject' : null;
  switch (action.type) {
    case 'set_reminder':
      return { kind: 'reminder', text: `Reminder ${formatDue(action.due ?? '')}: ${action.title}` };
    case 'add_note':
      return { kind: 'note', text: `Note “${action.title}” saved to ${subject ? `${subject}’s board` : 'your board'}` };
    case 'add_task':
      return { kind: 'task', text: `Task added to ${subject ?? 'the'} planner: ${action.title}` };
    case 'set_exam_date': {
      const day = action.due ? new Date(`${action.due.slice(0, 10)}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
      return { kind: 'exam', text: `${subject ?? 'Exam'} exam date set to ${day}` };
    }
    default:
      return { kind: 'open', text: `Opened ${SECTION_NAMES[action.section ?? ''] ?? action.section}` };
  }
};

export const offerLabel = (action: AssistantAction, currentSubjectId: string | null, accountNames: Record<string, string>) => {
  const names = subjectNames(accountNames);
  const subject = names[action.subject_id ?? currentSubjectId ?? ''];
  switch (action.type) {
    case 'set_reminder': return `Remind me ${formatDue(action.due ?? '')}: ${action.title}`;
    case 'add_note': return `Save a note: ${action.title}`;
    case 'add_task': return `Add to ${subject ?? 'the'} plan: ${action.title}`;
    case 'set_exam_date': {
      const day = action.due ? new Date(`${action.due.slice(0, 10)}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
      return `Set ${subject ?? 'the'} exam date to ${day}`;
    }
    default: return `Open ${SECTION_NAMES[action.section ?? ''] ?? action.section}`;
  }
};

export const askNotificationPermission = () => {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
};
