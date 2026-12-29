import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Calendar, ChevronsUpDown, LayoutDashboard, LogOut, Moon, Plus, Settings2, Shield, Sun, TrendingUp, Users, LucideIcon } from 'lucide-react';
import { cn } from './UIComponents';
import { Logo } from './Logo';
import { DevStudentSwitcher } from './DevStudentSwitcher';
import { AIAllowance } from './AIAllowance';
import { signOut } from '../services/authService';
import { useIsAdmin } from '../services/adminService';
import { useTheme } from '../services/theme';
import { syncProfile, useProfileCache } from '../services/profileService';
import { SUBJECTS_CHANGED, useAllSubjects } from '../hooks/useAllSubjects';
import { useSubjectProgress } from '../hooks/useSubjectProgress';

// The signed-in app's frame: a flat sidebar against the edge, and the page beside it. Phones get
// the main pages as a bar along the bottom.

export { SUBJECTS_CHANGED };

const NAV: { to: string; label: string; short: string; icon: LucideIcon }[] = [
  { to: '/dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { to: '/planner', label: 'Planner', short: 'Planner', icon: Calendar },
  { to: '/progress', label: 'My progress', short: 'Progress', icon: TrendingUp },
  { to: '/groups', label: 'Study groups', short: 'Groups', icon: Users },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings2 },
];

const ADMIN = { to: '/admin', label: 'Admin', short: 'Admin', icon: Shield };
const useNav = () => (useIsAdmin() ? [...NAV, ADMIN] : NAV);

const SubjectLink: React.FC<{ id: string; name: string; open: boolean }> = ({ id, name, open }) => {
  const progress = useSubjectProgress().byId[id];
  const days = progress?.daysLeft;
  const share = progress?.topics.length ? Math.round(progress.topics.filter(t => t.state === 'done').length / progress.topics.length * 100) : 0;
  return (
    <NavLink to={`/subject/${id}`} aria-current={open ? 'page' : undefined} title={name}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-item px-3 pb-3 pt-2.5 text-white transition-colors hover:bg-white/5">
      <span className={cn('truncate', open && 'font-medium')}>{name}</span>
      {days != null && days >= 0 && <span className="text-[15px] leading-[1.6] text-soft">{days === 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`}</span>}
      <span className="col-span-2 h-[3px] bg-rail" aria-hidden="true"><span className="block h-full bg-done" style={{ width: `${share}%` }} /></span>
    </NavLink>
  );
};

const Account: React.FC = () => {
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();
  const { name, photo } = useProfileCache();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key); };
  }, [open]);
  const item = 'flex h-11 w-full items-center gap-3 rounded-[14px] px-3 text-left hover:bg-field';
  return (
    <div ref={box} className="relative border-t border-rail pt-3">
      {open && (
        <div className="animate-in absolute inset-x-0 bottom-full mb-2 rounded-card bg-panel p-1.5 text-ink shadow-[0_8px_24px_rgba(0,0,0,.3)] dark:bg-field">
          <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={toggle}>
            {theme === 'dark' ? <Sun className="h-5 w-5" strokeWidth={1.75} /> : <Moon className="h-5 w-5" strokeWidth={1.75} />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={async () => { await signOut(); navigate('/'); }}>
            <LogOut className="h-5 w-5" strokeWidth={1.75} />Sign out
          </button>
        </div>
      )}
      <button type="button" aria-expanded={open} aria-label={`Account, ${name}`} onClick={() => setOpen(!open)} className="flex h-12 w-full items-center gap-3 rounded-item px-3 text-left transition-colors hover:bg-white/5">
        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-done text-[16px] font-medium text-on">
          {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <ChevronsUpDown className="h-[18px] w-[18px] shrink-0 text-soft" strokeWidth={1.75} />
      </button>
    </div>
  );
};

const Sidebar: React.FC<{ context?: React.ReactNode }> = ({ context }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { subjects, ready } = useAllSubjects();
  const pages = useNav();
  const current = pathname.match(/^\/subject\/([^/?]+)/)?.[1];
  return (
    <aside className="ip-side hidden w-[272px] shrink-0 flex-col bg-side px-4 pb-4 pt-7 text-white lg:flex">
      <NavLink to="/dashboard" className="mb-8 self-start rounded-item px-3" aria-label="IntelliPrep dashboard"><Logo /></NavLink>
      <nav className="grid gap-0.5" aria-label="Main">
        {pages.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => cn('flex h-[42px] items-center gap-3 rounded-item px-3 transition-colors', isActive ? 'bg-rail font-medium text-white' : 'text-soft hover:text-white')}>
            <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />{label}
          </NavLink>
        ))}
      </nav>
      <div className="mb-1.5 ml-3 mr-1 mt-7 flex h-8 items-center justify-between text-[15px] text-soft">
        Subjects
        <button type="button" onClick={() => navigate('/dashboard?new=1')} title="Add a subject" aria-label="Add a subject" className="grid h-8 w-8 place-items-center rounded-item hover:bg-rail hover:text-white"><Plus className="h-[18px] w-[18px]" /></button>
      </div>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        {ready && !subjects.length && <button type="button" onClick={() => navigate('/dashboard?new=1')} className="px-3 py-2 text-left text-soft hover:text-white">Add your first subject</button>}
        {subjects.map(({ id, name }) => (
          <div key={id}>
            <SubjectLink id={id} name={name} open={id === current} />
            {id === current && context && <div className="pb-3 pt-0.5">{context}</div>}
          </div>
        ))}
      </div>
      <AIAllowance />
      <DevStudentSwitcher />
      <Account />
    </aside>
  );
};

/** The open subject's sections, listed under it in the sidebar. */
export const ContextItem: React.FC<{ icon?: React.ElementType; label: string; active: boolean; badge?: number; onClick: () => void }> = ({ label, active, badge, onClick }) => (
  <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined}
    className={cn('flex h-[36px] w-full items-center justify-between rounded-item pl-6 pr-3 text-left text-[16px] transition-colors', active ? 'bg-rail font-medium text-white' : 'text-soft hover:text-white')}>
    {label}
    {badge ? <span className="text-[15px] text-here">{badge}</span> : null}
  </button>
);

interface AppShellProps {
  /** The page heading. */
  title: React.ReactNode;
  /** One quiet line under the heading. */
  note?: React.ReactNode;
  /** Buttons on the right of the heading. */
  actions?: React.ReactNode;
  /** Shown in the sidebar under the open subject (its sections). */
  context?: React.ReactNode;
  /** Floats at the bottom centre of the page (a subject's sections). */
  dock?: React.ReactNode;
  /** "fill": the page is one fixed-height area that scrolls inside itself (chat, canvas). */
  mode?: 'scroll' | 'fill';
  /** Extra classes for the page's content column. */
  bodyClassName?: string;
  children: React.ReactNode;
}

// The profile (name, photo, goal) is refreshed from the account once per visit.
let profileSynced = false;

export const AppShell: React.FC<AppShellProps> = ({ title, note, actions, context, dock, mode = 'scroll', bodyClassName, children }) => {
  useEffect(() => {
    if (!profileSynced) { profileSynced = true; syncProfile(); }
  }, []);
  const fill = mode === 'fill';
  const pages = useNav();
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ground lg:flex-row">
      <Sidebar context={context} />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <main id="page" className={cn('min-h-0 min-w-0 flex-1', fill ? 'flex flex-col overflow-hidden' : 'overflow-y-auto')}>
        <div className={cn('ip-page mx-auto w-full px-4 pt-6 lg:px-10 lg:pt-9', fill ? 'flex min-h-0 flex-1 flex-col pb-4 lg:pb-6' : 'max-w-[1640px] pb-32 lg:pb-44')}>
          <div className={cn('min-w-0', fill && 'flex min-h-0 flex-1 flex-col', bodyClassName)}>
            <header className={cn('flex shrink-0 flex-wrap items-center gap-3', fill ? 'mb-4' : 'mb-5 lg:mb-7')}>
              <div className="mr-auto min-w-0 max-w-full"><h1 className="[overflow-wrap:anywhere]">{title}</h1>{note && <p className="mt-1 text-muted">{note}</p>}</div>
              {actions}
            </header>
            {children}
          </div>
        </div>
      </main>
      {dock && <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-3 lg:bottom-6 [&>*]:pointer-events-auto">{dock}</div>}
      </div>
      <nav aria-label="Main" className="safe-bottom z-30 grid shrink-0 auto-cols-fr grid-flow-col bg-side px-1 lg:hidden">
        {pages.map(({ to, short, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-[14px]', isActive ? 'text-here' : 'text-soft')}>
            <Icon className="h-5 w-5" strokeWidth={1.75} />{short}
          </NavLink>
        ))}
      </nav>
    </div>
  );
};
