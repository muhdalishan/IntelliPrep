import { useEffect, useState } from 'react';
import { apiFetch, DEV_STUDENT_KEY } from './apiClient';

// The admin panel. The server decides who is an admin on every call; `useIsAdmin` only decides
// whether to show the link. Money is in US dollars, and "month" means the last 30 days.

export interface DayUse { day: string; cost_usd: number; requests: number }
export type Feature = 'chat' | 'live' | 'quizzes' | 'flashcards' | 'summaries' | 'exams' | 'notes' | 'documents' | 'voice' | 'other';
export interface FeatureUse { feature: Feature; cost_usd: number; requests: number; seconds: number }

export interface Overview {
  students: number; new_this_week: number; active_today: number; paused: number; blocked: number;
  cost_today_usd: number; cost_month_usd: number; requests_today: number; default_daily_usd: number;
  days: DayUse[]; features: FeatureUse[];
}

export interface Student {
  id: string; name: string; email: string; avatar_url: string | null; joined: string; subjects: number;
  used_today_usd: number; used_week_usd: number; used_month_usd: number; live_seconds_month: number;
  daily_usd: number; custom_daily: boolean; bonus_usd: number;
  paused: boolean; admin: boolean; owner: boolean;
  /** The last day they used the AI. */
  last_used: string | null;
  blocked_at: string | null; block_reason: string;
}

export type Show = 'all' | 'custom' | 'paused' | 'blocked' | 'admins';
export type Sort = 'usage' | 'month' | 'name' | 'newest';
export interface StudentPage { total: number; page: number; pages: number; students: Student[] }

export interface LogEntry {
  id: number; at: string; admin: string; student: string | null;
  action: 'daily' | 'bonus' | 'paused' | 'resumed' | 'admin_added' | 'admin_removed' | 'default' | 'blocked' | 'unblocked' | 'deleted';
  detail: {
    /** Why they were blocked. */
    reason?: string;
    /** Of a deleted account. */
    name?: string;
    before_usd?: number; after_usd?: number | null; usd?: number;
    /** In credits, from before budgets were in dollars. */
    before?: number; after?: number | null; credits?: number;
  };
}
export interface StudentDetail { student: Student; days: DayUse[]; features: FeatureUse[]; log: LogEntry[] }

const send = <T>(method: string, path: string, body: unknown) => apiFetch<T>(`/admin${path}`, { method, body: JSON.stringify(body) });

export const getOverview = () => apiFetch<Overview>('/admin/overview');
export const getLog = () => apiFetch<LogEntry[]>('/admin/log');
export const getStudents = (query: { search: string; show: Show; sort: Sort; page: number }) =>
  apiFetch<StudentPage>(`/admin/students?${new URLSearchParams({ ...query, page: String(query.page) })}`);
export const getStudent = (id: string) => apiFetch<StudentDetail>(`/admin/students/${id}`);
export const setDaily = (id: string, usd: number | null) =>
  send<Student>('PATCH', `/students/${id}`, usd === null ? { use_default: true } : { daily_usd: usd });
export const setPaused = (id: string, paused: boolean) => send<Student>('PATCH', `/students/${id}`, { paused });
export const setBlocked = (id: string, blocked: boolean, reason = '') => send<Student>('PUT', `/students/${id}/block`, { blocked, reason });
/** For good. `email` is theirs, typed by the admin to confirm. */
export const deleteStudent = (id: string, email: string) => apiFetch<void>(`/admin/students/${id}?${new URLSearchParams({ email })}`, { method: 'DELETE' });
export const addBonus = (id: string, usd: number) => send<Student>('POST', `/students/${id}/bonus`, { usd });
export const setAdmin = (id: string, admin: boolean) => send<Student>('PUT', `/students/${id}/role`, { admin });
export const setDefaultDaily = (usd: number) => send<{ daily_usd: number }>('PUT', '/settings', { daily_usd: usd });

const who = () => localStorage.getItem('ip_owner') ?? localStorage.getItem(DEV_STUDENT_KEY) ?? '';
let asked: { who: string; answer: Promise<boolean> } | null = null;

/** null while the server hasn't answered yet. */
export const useIsAdmin = (): boolean | null => {
  const [admin, setIsAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    let here = true;
    if (asked?.who !== who()) {
      asked = { who: who(), answer: apiFetch<{ admin: boolean }>('/admin/access').then(a => a.admin).catch(() => { asked = null; return false; }) };
    }
    asked.answer.then(yes => { if (here) setIsAdmin(yes); });
    return () => { here = false; };
  }, []);
  return admin;
};
