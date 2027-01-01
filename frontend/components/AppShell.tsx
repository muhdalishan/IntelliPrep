import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Calendar, ChevronsUpDown, ClipboardCheck, LayoutDashboard, LogOut, Menu, Moon, Plus, Settings2, Shield, Sun, TrendingUp, Users, X, LucideIcon } from 'lucide-react';
import { cn } from './UIComponents';
import { Logo } from './Logo';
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

interface NavEntry { to: string; label: string; short: string; icon: LucideIcon; mobile?: boolean }

const PRIMARY_NAV: NavEntry[] = [
  { to: '/dashboard', label: 'Home', short: 'Home', icon: LayoutDashboard, mobile: true },
  { to: '/exams', label: 'Exams', short: 'Exams', icon: ClipboardCheck, mobile: true },
  { to: '/progress', label: 'Progress', short: 'Progress', icon: TrendingUp, mobile: true },
  { to: '/planner', label: 'Planner', short: 'Planner', icon: Calendar, mobile: true },
  { to: '/groups', label: 'Groups', short: 'Groups', icon: Users, mobile: true },
];

const SETTINGS_ITEM: NavEntry = { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings2 };
const ADMIN_ITEM: NavEntry = { to: '/admin', label: 'Admin', short: 'Admin', icon: Shield };

const useDesktopNav = () => (useIsAdmin() ? [...PRIMARY_NAV, SETTINGS_ITEM, ADMIN_ITEM] : [...PRIMARY_NAV, SETTINGS_ITEM]);
const useIsExamsRoute = () => {
  const { pathname } = useLocation();
  return pathname === '/exams' || /^\/subject\/[^/]+\/exams$/.test(pathname);
};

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
  const item = 'flex h-11 w-full items-center gap-3 rounded-[14px] px-3 text-left hover:bg-field';
  const menu = open && (
    <div className={cn('animate-in absolute z-40 rounded-card bg-panel p-1.5 text-ink shadow-[0_8px_24px_rgba(0,0,0,.3)] dark:bg-field',
      compact ? 'right-0 top-full mt-2 w-56' : 'inset-x-0 bottom-full mb-2')}>
      {compact && (
        <>
          <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={() => { setOpen(false); navigate('/settings'); }}>
            <Settings2 className="h-5 w-5" strokeWidth={1.75} />Settings
          </button>
          {isAdmin && (
            <button type="button" className={cn(item, 'dark:hover:bg-line')} onClick={() => { setOpen(false); navigate('/admin'); }}>
              <Shield className="h-5 w-5" strokeWidth={1.75} />Admin
            </button>
          )}
          <div className="my-1 border-t border-line" />
        </>
      )}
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
          className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-done text-[16px] font-medium text-on ring-2 ring-transparent transition-shadow focus-visible:ring-here">
          {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
        </button>
      </div>
    );
  }
  return (
    <div ref={box} className="relative border-t border-rail pt-3">
      {menu}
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

const Sidebar: React.FC<{ context?: React.ReactNode; drawer?: boolean; onClose?: () => void }> = ({ context, drawer = false, onClose }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { subjects, ready } = useAllSubjects();
  const pages = useDesktopNav();
  const onExams = useIsExamsRoute();
  const current = pathname.match(/^\/subject\/([^/?]+)/)?.[1];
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
  }, [subjects.length, pages.length, context]);

  const content = (
    <aside data-drawer={drawer ? 'true' : undefined} className={cn('ip-side flex h-full min-h-0 w-[272px] shrink-0 flex-col bg-side px-4 pb-4 pt-5 text-white', drawer ? 'shadow-[8px_0_32px_rgba(0,0,0,.4)]' : 'hidden lg:flex')}>
      <div className="mb-5 flex shrink-0 items-center justify-between gap-2 px-3">
        <NavLink to="/dashboard" onClick={onClose} className="rounded-item" aria-label="IntelliPrep home"><Logo /></NavLink>
        {drawer && (
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid h-9 w-9 place-items-center rounded-item text-soft hover:bg-rail hover:text-white">
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        )}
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
              <NavLink key={to} to={to} onClick={onClose} className={({ isActive }) => {
                const active = isActive || (to === '/exams' && onExams);
                return cn('flex h-10 items-center gap-3 rounded-item px-3 transition-colors', active ? 'bg-rail font-medium text-white' : 'text-soft hover:text-white');
              }}>
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />{label}
              </NavLink>
            ))}
          </nav>
          <div className="mb-1.5 ml-3 mr-1 mt-6 flex h-8 items-center justify-between text-[15px] text-soft">
            Subjects
            <button type="button" onClick={() => { onClose?.(); navigate('/dashboard?new=1'); }} title="Add a subject" aria-label="Add a subject" className="grid h-8 w-8 place-items-center rounded-item hover:bg-rail hover:text-white"><Plus className="h-[18px] w-[18px]" /></button>
          </div>
          {ready && !subjects.length && <button type="button" onClick={() => { onClose?.(); navigate('/dashboard?new=1'); }} className="px-3 py-2 text-left text-soft hover:text-white">Add your first subject</button>}
          {subjects.map(({ id, name }) => (
            <div key={id} onClick={onClose}>
              <SubjectLink id={id} name={name} open={id === current && !onExams} />
              {id === current && context && <div className="pb-3 pt-0.5">{context}</div>}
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
  if (!drawer) return content;
  return (
    <div className="fixed inset-0 z-[90] flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 h-full">{content}</div>
    </div>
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
  /** Hides the persistent desktop sidebar behind a compact Menu drawer toggle for full-width workspaces. */
  hideSidebar?: boolean;
  /** Extra classes for the page's content column. */
  bodyClassName?: string;
  children: React.ReactNode;
}

// The profile (name, photo, goal) is refreshed from the account once per visit.
let profileSynced = false;

export const AppShell: React.FC<AppShellProps> = ({ title, note, actions, context, dock, mode = 'scroll', hideSidebar = false, bodyClassName, children }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    if (!profileSynced) { profileSynced = true; syncProfile(); }
  }, []);
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const fill = mode === 'fill';
  const onExams = useIsExamsRoute();
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ground lg:flex-row">
      {!hideSidebar && <Sidebar context={context} />}
      {hideSidebar && menuOpen && <Sidebar context={context} drawer onClose={() => setMenuOpen(false)} />}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <main id="page" className={cn('min-h-0 min-w-0 flex-1', fill ? 'flex flex-col overflow-hidden' : 'overflow-y-auto')}>
        <div className={cn(
          'ip-page mx-auto w-full',
          fill && hideSidebar
            ? 'flex min-h-0 flex-1 flex-col px-3 pt-3 lg:px-4 lg:pt-3'
            : fill
              ? 'flex min-h-0 flex-1 flex-col px-4 pt-6 lg:px-10 lg:pt-9'
              : 'max-w-[1640px] px-4 pt-6 lg:px-10 lg:pt-9',
          dock
            ? 'pb-36 lg:pb-28'
            : fill && hideSidebar
              ? 'pb-2 lg:pb-3'
              : fill
                ? 'pb-4 lg:pb-6'
                : 'pb-24 lg:pb-16',
        )}>
          <div className={cn('min-w-0', fill && 'flex min-h-0 flex-1 flex-col', bodyClassName)}>
            <header className={cn('flex shrink-0 flex-wrap items-start gap-x-3 gap-y-2 lg:items-center', fill && hideSidebar ? 'mb-2.5 lg:mb-3' : fill ? 'mb-4' : 'mb-5 lg:mb-7')}>
              <div className="flex min-w-0 flex-1 items-start gap-2.5 lg:mr-auto lg:basis-56 lg:items-center">
                {hideSidebar && (
                  <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    aria-label="Open navigation menu"
                    title="Menu"
                    className="hidden h-9 w-9 shrink-0 place-items-center rounded-full bg-field text-ink transition-colors hover:bg-line lg:grid"
                  >
                    <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <h1 className="[overflow-wrap:anywhere]">{title}</h1>
                  {note && <p className={cn('text-muted', fill && hideSidebar ? 'mt-0.5' : 'mt-1')}>{note}</p>}
                </div>
                <Account compact />
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2 max-lg:w-full">{actions}</div>}
            </header>
            {children}
          </div>
        </div>
      </main>
      {dock && <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-3 lg:bottom-6 [&>*]:pointer-events-auto">{dock}</div>}
      </div>
      <nav aria-label="Main" className="safe-bottom z-30 grid shrink-0 grid-cols-5 bg-side px-1 lg:hidden">
        {PRIMARY_NAV.map(({ to, short, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => {
            const active = isActive || (to === '/exams' && onExams);
            return cn('flex h-16 flex-col items-center justify-center gap-1 text-[13px]', active ? 'text-here' : 'text-soft');
          }}>
            <Icon className="h-5 w-5" strokeWidth={1.75} />{short}
          </NavLink>
        ))}
      </nav>
    </div>
  );
};
