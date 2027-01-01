// Single entry point for calls to the IntelliPrep backend.
// Sends the Supabase access token with every request once accounts are connected.
import { accessToken } from "./authService";
import { noticeBlock } from "./blocked";

export const API_URL = import.meta.env.VITE_API_URL || `${window.location.origin}/api`;

export class ApiError extends Error {
  /** `code` is set for errors the UI handles specially, e.g. "database_unavailable" or "offline". */
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** What to say when the server gives no reason: a crash there is not the student's mistake. */
const unexplained = (status: number) => (status >= 500
  ? 'Something went wrong on our side. Try again in a moment.'
  : 'The request was rejected. Check the input and try again.');

// Local development only: which test student this browser acts as (the backend ignores it elsewhere).
export const DEV_STUDENT_KEY = 'dev_student';
const devStudentHeader = (): Record<string, string> => {
  const student = localStorage.getItem(DEV_STUDENT_KEY);
  return student ? { 'X-Dev-User': student } : {};
};

// Vercel refuses requests over 4.5 MB. Bigger forms send their files straight to private storage
// and pass the API a small stand-in for each; other servers answer with no address and get the
// files directly.
const MAX_FORM_BYTES = 4 * 1024 * 1024;

const withStoredFiles = async (form: FormData): Promise<FormData> => {
  const entries = [...form.entries()];
  const total = entries.reduce((sum, [, value]) => sum + (value instanceof File ? value.size : 0), 0);
  if (total <= MAX_FORM_BYTES) return form;
  const smaller = new FormData();
  for (const [name, value] of entries) {
    if (!(value instanceof File) || !value.size) { smaller.append(name, value); continue; }
    const target = await apiFetch<{ url: string | null; reference: string | null }>('/uploads', {
      method: 'POST',
      body: JSON.stringify({ size: value.size }),
    });
    if (!target.url || !target.reference) return form;
    const sent = await fetch(target.url, {
      method: 'PUT',
      body: value,
      headers: { 'Content-Type': value.type || 'application/octet-stream' },
    }).catch(() => null);
    if (!sent?.ok) throw new ApiError(sent?.status ?? 0, "The file couldn't be uploaded. Try again.");
    smaller.append(name, new File([target.reference], value.name, { type: value.type }));
  }
  return smaller;
};

export const apiFetch = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  // File uploads send FormData; the browser sets its multipart Content-Type itself.
  const isForm = init.body instanceof FormData;
  const body = init.body instanceof FormData ? await withStoredFiles(init.body) : init.body;
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      body,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : devStudentHeader()),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, "Can't reach the IntelliPrep server. Is the backend running?", 'offline');
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    noticeBlock(response.status, problem);
    const detail = typeof problem.detail === 'string' ? problem.detail : unexplained(response.status);
    if (response.status === 401 && token) {
      throw new ApiError(401, 'Your session has ended. Sign in again.', 'signed_out');
    }
    throw new ApiError(response.status, detail, problem.code);
  }
  if (init.method && init.method !== 'GET') window.dispatchEvent(new CustomEvent(API_WRITE_EVENT, { detail: init.method }));
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
};

/** Fired after every successful write, with its method (POST, DELETE...), e.g. so the AI allowance meter refreshes. */
export const API_WRITE_EVENT = 'ip-api-write';

/**
 * POSTs JSON and reads a newline-delimited JSON stream, calling `onLine` with each line as it
 * arrives (for answers shown while they're written). Same sign-in and errors as apiFetch.
 */
export const apiStream = async (path: string, body: unknown, onLine: (line: any) => void): Promise<void> => {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : devStudentHeader()),
      },
    });
  } catch {
    throw new ApiError(0, "Can't reach the IntelliPrep server. Is the backend running?", 'offline');
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    noticeBlock(response.status, data);
    if (response.status === 401 && token) throw new ApiError(401, 'Your session has ended. Sign in again.', 'signed_out');
    throw new ApiError(response.status, typeof data.detail === 'string' ? data.detail : unexplained(response.status), data.code);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) onLine(JSON.parse(line));
    if (done) break;
  }
  if (pending.trim()) onLine(JSON.parse(pending));
  window.dispatchEvent(new Event(API_WRITE_EVENT));
};

/** Downloads a protected file (e.g. a chat attachment) as a Blob, with the same sign-in as apiFetch. */
export const apiBlob = async (path: string): Promise<Blob> => {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : devStudentHeader(),
    });
  } catch {
    throw new ApiError(0, "Can't reach the IntelliPrep server.", 'offline');
  }
  if (!response.ok) throw new ApiError(response.status, response.status === 404 ? 'File not found.' : 'Could not open the file.');
  return response.blob();
};
