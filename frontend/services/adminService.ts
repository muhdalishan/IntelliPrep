import { useEffect, useState } from 'react';
import { apiFetch, DEV_STUDENT_KEY } from './apiClient';

// The admin panel. The server decides who is an admin on every call; `useIsAdmin` only decides
// whether to show the link. 1 credit is 1,000 AI tokens.

export interface DayUse { day: string; credits: number; requests: number }

export interface Overview {
  students: number; new_this_week: number; active_today: number; credits_today: number; requests_today: number;
  paused: number; default_daily_credits: number; days: DayUse[];
}

export interface Student {
  id: string; name: string; email: string; avatar_url: string | null; joined: string; subjects: number;
  used_today: number; used_week: number; daily_credits: number; custom_daily: boolean; bonus_credits: number;
  paused: boolean; admin: boolean; owner: boolean;
}

export type Show = 'all' | 'custom' | 'paused' | 'admins';
export type Sort = 'usage' | 'name' | 'newest';
export interface StudentPage { total: number; page: number; pages: number; students: Student[] }

export interface LogEntry {
  id: number; at: string; admin: string; student: string | null;
  action: 'daily' | 'bonus' | 'paused' | 'resumed' | 'admin_added' | 'admin_removed' | 'default';
  detail: { before?: number; after?: number | null; credits?: number };
}
export interface StudentDetail { student: Student; days: DayUse[]; log: LogEntry[] }

const send = <T>(method: string, path: string, body: unknown) => apiFetch<T>(`/admin${path}`, { method, body: JSON.stringify(body) });

export const getOverview = () => apiFetch<Overview>('/admin/overview');
export const getLog = () => apiFetch<LogEntry[]>('/admin/log');
export const getStudents = (query: { search: string; show: Show; sort: Sort; page: number }) =>
  apiFetch<StudentPage>(`/admin/students?${new URLSearchParams({ ...query, page: String(query.page) })}`);
export const getStudent = (id: string) => apiFetch<StudentDetail>(`/admin/students/${id}`);
export const setDaily = (id: string, credits: number | null) =>
  send<Student>('PATCH', `/students/${id}`, credits === null ? { use_default: true } : { daily_credits: credits });
export const setPaused = (id: string, paused: boolean) => send<Student>('PATCH', `/students/${id}`, { paused });
export const addBonus = (id: string, credits: number) => send<Student>('POST', `/students/${id}/bonus`, { credits });
export const setAdmin = (id: string, admin: boolean) => send<Student>('PUT', `/students/${id}/role`, { admin });
export const setDefaultDaily = (credits: number) => send<{ daily_credits: number }>('PUT', '/settings', { daily_credits: credits });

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
