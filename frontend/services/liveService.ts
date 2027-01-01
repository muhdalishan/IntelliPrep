import { accessToken } from './authService';
import { API_URL, apiFetch, DEV_STUDENT_KEY } from './apiClient';
import { reportError } from './monitoring';

// Talking to Ollie. The browser speaks to OpenAI directly; the server opens the call, keeps count of
// what it costs, and looks things up in the student's notes.

export interface LiveSession {
  id: string;
  /** The answer that completes the connection. */
  sdp: string;
  model: string;
  max_seconds: number;
}

export interface LiveBudget {
  /** Share of today's budget left, 0 to 1. */
  left: number;
  /** The server wants the call over; `reason` says why. */
  end: boolean;
  reason: string | null;
}

export interface Passage { text: string; source: string }

// Leaving the page gives no time to ask for the sign-in again, so the last one is kept for endLive.
let token: string | null = null;
const post = async <T>(path: string, body: unknown): Promise<T> => {
  token = await accessToken();
  return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
};

export const openLive = (offer: { sdp: string; assistant_name: string; subject_id: string | null; page_title: string | null }) =>
  post<LiveSession>('/live/sessions', offer);

/** Passes on what one answer used, or with nulls only says the call is still going. */
export const reportLiveUsage = (id: string, responseId: string | null, usage: unknown) =>
  post<LiveBudget>(`/live/sessions/${id}/usage`, { response_id: responseId, usage });

export const searchLiveNotes = (id: string, query: string) =>
  post<{ passages: Passage[] }>(`/live/sessions/${id}/notes`, { query });

/** Tells the server the call is over. Sent at once and outlives the page, so it also works while leaving. */
export const endLive = (id: string) => {
  const student = localStorage.getItem(DEV_STUDENT_KEY);
  fetch(`${API_URL}/live/sessions/${id}/end`, {
    method: 'POST',
    keepalive: true,
    headers: token ? { Authorization: `Bearer ${token}` } : student ? { 'X-Dev-User': student } : {},
  }).catch(reportError);
};
