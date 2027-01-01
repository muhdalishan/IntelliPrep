import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Calendar, ChevronsUpDown, LayoutDashboard, LogOut, Moon, Plus, Settings2, Shield, Sun, TrendingUp, UserRound, Users, LucideIcon } from 'lucide-react';
import { cn } from './UIComponents';
import { Logo } from './Logo';
import { AIAllowance } from './AIAllowance';
import { signOut } from '../services/authService';
import { useIsAdmin } from '../services/adminService';
import { useTheme } from '../services/theme';
import { syncProfile, useProfileCache } from '../services/profileService';
import { SUBJECTS_CHANGED, useAllSubjects } from '../hooks/useAllSubjects';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { studyDaysThisWeek } from '../services/studyStore';

// The signed-in app's frame: a flat sidebar against the edge, and the page beside it. Phones get
// the main pages as a bar along the bottom.

export { SUBJECTS_CHANGED };

interface NavEntry { to: string; label: string; short: string; icon: LucideIcon; mobile?: boolean }

const PRIMARY_NAV: NavEntry[] = [
  { to: '/dashboard', label: 'Home', short: 'Home', icon: LayoutDashboard, mobile: true },
  { to: '/progress', label: 'Progress', short: 'Progress', icon: TrendingUp, mobile: true },
  { to: '/planner', label: 'Planner', short: 'Planner', icon: Calendar, mobile: true },
  { to: '/groups', label: 'Groups', short: 'Groups', icon: Users, mobile: true },
];

const PROFILE_ITEM: NavEntry = { to: '/profile', label: 'Profile', short: 'Profile', icon: UserRound };
const ADMIN_ITEM: NavEntry = { to: '/admin', label: 'Admin', short: 'Admin', icon: Shield };

const useDesktopNav = () => (useIsAdmin() ? [...PRIMARY_NAV, PROFILE_ITEM, ADMIN_ITEM] : [...PRIMARY_NAV, PROFILE_ITEM]);

const SubjectLink: React.FC<{ id: string; name: string; open: boolean }> = ({ id, name, open }) => {
  const progress = useSubjectProgress().byId[id];
  const days = progress?.daysLeft;
  const share = progress?.topics.length ? Math.round(progress.topics.filter(t => t.state === 'done').length / progress.topics.length * 100) : 0;
  return (
    <NavLink to={`/subject/${id}`} aria-current={open ? 'page' : undefined} title={name}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-item px-3 pb-3 pt-2.5 text-white transition-colors hover:bg-white/5">
      <span className={cn('truncate', open && 'font-medium')}>{name}</span>
      {days != null && days >= 0 && <span className="text-[15px] leading-[1.6] text-soft">{days === 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`}</span>}
      <span className="col-span-2 h-0.5 bg-rail" aria-hidden="true"><span className="block h-full bg-done" style={{ width: `${share}%` }} /></span>
    </NavLink>
  );
};

const Account: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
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
  const item = 'flex h-11 w-full items-center gap-3 rounded-item px-3 text-left hover:bg-field';
  const link = (to: string, Icon: LucideIcon, label: string) => (
    <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={() => { setOpen(false); navigate(to); }}>
      <Icon className="h-5 w-5" strokeWidth={1.75} />{label}
    </button>
  );
  const menu = open && (
    <div className={cn('animate-in absolute z-40 rounded-card bg-panel p-1.5 text-ink shadow-[0_4px_16px_rgba(0,0,0,.18)] dark:bg-field',
      compact ? 'right-0 top-full mt-2 w-56' : 'inset-x-0 bottom-full mb-2')}>
      {/* On wider screens these two are in the sidebar. */}
      {compact && link('/profile', UserRound, 'Profile')}
      {link('/settings', Settings2, 'Settings')}
      {compact && isAdmin && link('/admin', Shield, 'Admin')}
      <div className="my-1 border-t border-line" />
      <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={toggle}>
        {theme === 'dark' ? <Sun className="h-5 w-5" strokeWidth={1.75} /> : <Moon className="h-5 w-5" strokeWidth={1.75} />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}
      </button>
      <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={async () => { await signOut(); navigate('/'); }}>
        <LogOut className="h-5 w-5" strokeWidth={1.75} />Sign out
      </button>
    </div>
  );
  if (compact) {
    return (
      <div ref={box} className="relative lg:hidden">
        {menu}
        <button type="button" aria-expanded={open} aria-label={`Account menu, ${name}`} onClick={() => setOpen(!open)}
          className="-mr-1.5 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full">
          <span className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-ink/10 text-[15px] font-medium text-ink">
            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
          </span>
        </button>
      </div>
    );
  }
  return (
    <div ref={box} className="relative border-t border-rail pt-3">
      {menu}
      <button type="button" aria-expanded={open} aria-label={`Account, ${name}`} onClick={() => setOpen(!open)} className="flex h-12 w-full items-center gap-3 rounded-item px-3 text-left transition-colors hover:bg-white/5">
        <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-rail text-[14px] font-medium text-white">
          {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <ChevronsUpDown className="h-[18px] w-[18px] shrink-0 text-soft" strokeWidth={1.75} />
      </button>
    </div>
  );
};

const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { subjects, ready } = useAllSubjects();
  const pages = useDesktopNav();
  const current = pathname.match(/^\/subject\/([^/?]+)/)?.[1];
  const studied = `${studyDaysThisWeek()} of ${Number(localStorage.getItem('goal_days') || 5)} days this week`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => setMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    check();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    window.addEventListener('resize', check);
    return () => { ro?.disconnect(); window.removeEventListener('resize', check); };
  }, [subjects.length, pages.length, current]);

  return (
    <aside className="ip-side hidden h-full min-h-0 w-[272px] shrink-0 flex-col bg-side px-4 pb-4 pt-5 text-white lg:flex">
      <div className="mb-5 flex shrink-0 items-center justify-between gap-2 px-3">
        <NavLink to="/dashboard" className="rounded-item" aria-label="IntelliPrep home"><Logo /></NavLink>
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={e => {
            const el = e.currentTarget;
            setMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
          }}
          className="h-full overflow-y-auto overscroll-contain pb-4 pr-1"
        >
          <nav className="grid gap-0.5" aria-label="Main">
            {pages.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => {
                return cn('flex h-10 items-center gap-3 rounded-item px-3 transition-colors', isActive ? 'bg-rail font-medium text-white' : 'text-soft hover:text-white');
              }}>
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />{label}
              </NavLink>
            ))}
          </nav>
          <div className="mb-1.5 ml-3 mr-1 mt-6 flex h-8 items-center justify-between text-[15px] text-soft">
            Subjects
            <button type="button" onClick={() => navigate('/dashboard?new=1')} title="Add a subject" aria-label="Add a subject" className="grid h-8 w-8 place-items-center rounded-item hover:bg-rail hover:text-white"><Plus className="h-[18px] w-[18px]" /></button>
          </div>
          {ready && !subjects.length && <button type="button" onClick={() => navigate('/dashboard?new=1')} className="px-3 py-2 text-left text-soft hover:text-white">Add your first subject</button>}
          {subjects.map(({ id, name }) => (
            <div key={id}>
              <SubjectLink id={id} name={name} open={id === current} />
              <div aria-hidden={id !== current} className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none', id === current ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0')}>
                <p className="min-h-0 overflow-hidden px-3 text-[15px] text-soft"><span className="block pb-3 pt-1.5">Studied {studied}</span></p>
              </div>
            </div>
          ))}
        </div>
        {moreBelow && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-side to-transparent" />
        )}
      </div>
      <div className="shrink-0">
        <AIAllowance />
        <Account />
      </div>
    </aside>
  );
};

// The profile (name, photo, goal) is refreshed from the account once per visit.
let profileSynced = false;

/** What stays put while the student moves around: the sidebar, or the bar along the bottom on phones. Each page goes inside. */
export const AppFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useEffect(() => {
    if (!profileSynced) { profileSynced = true; syncProfile(); }
  }, []);
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ground lg:flex-row">
      <Sidebar />
      {children}
      <nav aria-label="Main" className="ip-phonebar safe-bottom z-30 grid shrink-0 grid-cols-4 bg-side px-1 lg:hidden">
        {PRIMARY_NAV.map(({ to, short, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => {
            return cn('flex h-14 flex-col items-center justify-center gap-1 text-[12px]', isActive ? 'text-here' : 'text-soft');
          }}>
            <Icon className="h-5 w-5" strokeWidth={1.75} />{short}
          </NavLink>
        ))}
      </nav>
    </div>
  );
};

interface AppShellProps {
  /** The page heading. */
  title: React.ReactNode;
  /** One quiet line under the heading. */
  note?: React.ReactNode;
  /** Buttons on the right of the heading. */
  actions?: React.ReactNode;
  /** On phones the buttons take the account button's place beside the heading, not a line of their own. */
  inlineActions?: boolean;
  /** A subject's sections: tabs under the heading on phones, floating at the bottom centre on wider screens. */
  dock?: React.ReactNode;
  /** "fill": the page is one fixed-height area that scrolls inside itself (chat, canvas). */
  mode?: 'scroll' | 'fill';
  /** Extra classes for the page's content column. */
  bodyClassName?: string;
  children: React.ReactNode;
}

/** A page's heading and content, beside the sidebar. */
export const AppShell: React.FC<AppShellProps> = ({ title, note, actions, inlineActions = false, dock, mode = 'scroll', bodyClassName, children }) => {
  const fill = mode === 'fill';
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
    <main id="page" className={cn('min-h-0 min-w-0 flex-1', fill ? 'flex flex-col overflow-hidden' : 'overflow-y-auto')}>
      <div className={cn(
        'ip-page mx-auto w-full',
        fill
          ? 'flex min-h-0 flex-1 flex-col px-4 pt-6 lg:px-10 lg:pt-9'
          // The owl rests against the right edge: wide screens leave it a margin, phones a gap to scroll to.
          : 'max-w-[1640px] px-4 pt-6 lg:pl-10 lg:pr-20 lg:pt-9',
        dock ? 'pb-28' : fill ? 'pb-4 lg:pb-6' : 'pb-28 lg:pb-16',
      )}>
        <div className={cn('min-w-0', fill && 'flex min-h-0 flex-1 flex-col', bodyClassName)}>
          <header className={cn('flex shrink-0 flex-wrap items-start gap-x-3 gap-y-2 lg:items-center', fill ? 'mb-4' : 'mb-5 lg:mb-7')}>
            <div className="flex min-w-0 flex-1 items-start gap-2.5 lg:mr-auto lg:basis-56 lg:items-center">
              <div className="min-w-0 flex-1">
                <h1 className="[overflow-wrap:anywhere]">{title}</h1>
                {note && <p className="mt-1 text-muted">{note}</p>}
              </div>
              {!inlineActions && <Account compact />}
            </div>
            {actions && <div className={cn('flex flex-wrap items-center gap-2', !inlineActions && 'max-lg:w-full')}>{actions}</div>}
            {dock && <div className="hidden lg:block">{dock}</div>}
          </header>
          {dock && <div className="sticky top-0 z-30 -mx-4 mb-4 bg-ground px-4 py-1.5 lg:hidden">{dock}</div>}
          {children}
        </div>
      </div>
    </main>
    </div>
  );
};
