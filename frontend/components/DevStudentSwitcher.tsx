import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { apiFetch, DEV_STUDENT_KEY } from '../services/apiClient';
import { realAccounts } from '../services/authService';
import { cn } from './UIComponents';

interface DevSession {
  current: { key: string; name: string };
  students: { key: string; name: string }[];
}

/**
 * Local development only: pick which test student this browser acts as, to try study groups
 * with "two people" on one machine. Renders nothing unless the backend is in local mode.
 */
export const DevStudentSwitcher: React.FC<{ className?: string }> = ({ className }) => {
  const [session, setSession] = useState<DevSession | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (realAccounts) return;
    apiFetch<DevSession>('/auth/dev-session').then(setSession).catch(() => setSession(null));
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!session) return null;

  const pick = (key: string) => {
    localStorage.setItem(DEV_STUDENT_KEY, key);
    window.location.reload();
  };

  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Local test mode: switch student to try groups on one computer"
        className="flex w-full justify-between gap-3 rounded-item px-3 py-2 text-left text-[15px] text-soft hover:text-white"
      >
        <span className="shrink-0">Testing as</span>
        <span className="truncate">{session.current.name}</span>
      </button>
      {open && (
        <ul role="listbox" aria-label="Test student" className="animate-in absolute inset-x-0 bottom-full z-50 mb-1 rounded-card bg-panel p-1.5 text-ink shadow-xl">
          {session.students.map(student => (
            <li key={student.key}>
              <button type="button" role="option" aria-selected={student.key === session.current.key} onClick={() => pick(student.key)}
                className="flex h-11 w-full items-center justify-between rounded-[14px] px-3 text-left hover:bg-field">
                {student.name}
                {student.key === session.current.key && <Check className="h-[18px] w-[18px]" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
