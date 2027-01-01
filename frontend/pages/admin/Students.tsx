import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RowsSkeleton } from '../../components/Skeleton';
import { Ban, ChevronLeft, ChevronRight, CircleCheck, Pause, Play, UserRound } from 'lucide-react';
import { confirmAction, notify } from '../../components/Feedback';
import { RowMenu } from '../../components/RowMenu';
import { Badge, Button, Card, cn, EmptyState, IconButton, Input, Select, TabBar } from '../../components/UIComponents';
import { getStudents, setBlocked, setPaused, Show, Sort, Student, StudentPage } from '../../services/adminService';
import { minutes } from './Features';
import { count, money } from './money';
import { StudentDialog } from './StudentDialog';

const Photo: React.FC<{ student: Student }> = ({ student }) => (
  <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-field text-[16px] font-medium" aria-hidden="true">
    {student.avatar_url ? <img src={student.avatar_url} alt="" className="h-full w-full object-cover" /> : student.name.charAt(0).toUpperCase()}
  </span>
);

/** Today's spending against the daily budget; orange once there is nothing left to use. */
const Today: React.FC<{ student: Student }> = ({ student }) => {
  const share = student.daily_usd > 0 ? Math.min(1, student.used_today_usd / student.daily_usd) : 1;
  const out = share >= 1 && student.bonus_usd <= 0;
  return (
    <span className="block w-full whitespace-nowrap lg:w-52">
      <span className="flex justify-between gap-3">
        <span>{money(student.used_today_usd)} <span className="text-muted">of {money(student.daily_usd)}<span className="lg:sr-only"> today</span></span></span>
        {out ? <span>Used up</span> : student.bonus_usd > 0 && <span className="text-muted">{money(student.bonus_usd)} extra</span>}
      </span>
      <span className="mt-1.5 block h-0.5 rounded-full bg-line"><span className={cn('block h-full rounded-full', out ? 'bg-here' : 'bg-mid')} style={{ width: `${share * 100}%` }} /></span>
    </span>
  );
};

const NOTHING: Record<Show, string> = { all: 'No students yet', custom: 'Everyone is on the default', paused: 'Nobody is paused', blocked: 'Nobody is blocked', admins: 'No admins yet' };

export const Students: React.FC<{ /** The filter to start on. */ first: Show; defaultDaily: number; onChange: () => void }> = ({ first, defaultDaily, onChange }) => {
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState<{ search: string; show: Show; sort: Sort; page: number }>({ search: '', show: first, sort: 'usage', page: 1 });
  const [found, setFound] = useState<StudentPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<{ student: Student; blocking: boolean } | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(q => (q.search === typed.trim() ? q : { ...q, search: typed.trim(), page: 1 })), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const load = useCallback(() => {
    const mine = ++latest.current;
    setFailed(false);
    getStudents(query).then(page => { if (mine === latest.current) setFound(page); }).catch(() => { if (mine === latest.current) setFailed(true); });
  }, [query]);
  useEffect(load, [load, defaultDaily]);
  const changed = () => { load(); onChange(); };
  const quick = async (change: () => Promise<Student>, done: string) => {
    try { await change(); notify(done, 'success'); changed(); } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save that", 'error'); }
  };
  const unblock = async (s: Student) => {
    if (await confirmAction({ title: `Unblock ${s.name}?`, message: 'They can sign in and use the app again.', confirmLabel: 'Unblock' })) await quick(() => setBlocked(s.id, false), `${s.name} can use the app again`);
  };

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto">Students{found && <span className="ml-2 text-muted">{count(found.total)}</span>}</h2>
        <Input type="search" aria-label="Search students" placeholder="Name or email" value={typed} onChange={e => setTyped(e.target.value)} className="w-full sm:w-64" />
        <Select aria-label="Sort by" value={query.sort} onChange={e => setQuery({ ...query, sort: e.target.value as Sort, page: 1 })}>
          <option value="usage">Most spent today</option><option value="month">Most spent in 30 days</option><option value="newest">Newest</option><option value="name">Name</option>
        </Select>
      </div>
      <TabBar<Show> size="sm" label="Which students" className="mb-3" value={query.show} onChange={show => setQuery({ ...query, show, page: 1 })}
        items={[{ id: 'all', label: 'Everyone' }, { id: 'custom', label: 'Own budget' }, { id: 'paused', label: 'AI paused' }, { id: 'blocked', label: 'Blocked' }, { id: 'admins', label: 'Admins' }]} />
      {failed ? <EmptyState pose="oops" title="Couldn’t load students" action={<Button onClick={load}>Try again</Button>} />
        : !found ? <RowsSkeleton label="Loading students" rows={4} className="min-h-72" />
          : !found.students.length ? <EmptyState title={query.search ? `Nobody matches “${query.search}”` : NOTHING[query.show]} />
            : (
              <>
                <div className="hidden gap-x-6 pb-1 text-[15px] text-muted lg:flex" aria-hidden="true">
                  <span className="flex-1" /><span className="w-52">Today</span><span className="w-20 text-right">30 days</span><span className="w-24 text-right">Live voice</span><span className="w-9" />
                </div>
                <ul>
                  {found.students.map(student => (
                    <li key={student.id} className="flex items-start gap-3 border-t border-line first:border-0 lg:items-center lg:gap-6">
                      <button type="button" onClick={() => setOpen({ student, blocking: false })} className="-ml-3 flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-2 rounded-item py-3 pl-3 text-left text-[16px] tabular-nums transition-colors hover:bg-field/60 lg:flex-nowrap">
                        <span className="flex w-full min-w-0 items-center gap-3 lg:w-auto lg:flex-1">
                          <Photo student={student} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="truncate font-medium">{student.name}</span>
                              {student.admin && <Badge>Admin</Badge>}{student.blocked_at && <Badge tone="danger">Blocked</Badge>}
                              {student.paused && <Badge tone="here">AI paused</Badge>}
                            </span>
                            <span className="block truncate text-[15px] text-muted">{student.email}</span>
                          </span>
                        </span>
                        <Today student={student} />
                        <span className="text-muted lg:w-20 lg:text-right lg:text-ink">{money(student.used_month_usd)}<span className="lg:sr-only"> in 30 days</span></span>
                        <span className="hidden text-muted lg:block lg:w-24 lg:text-right">{minutes(student.live_seconds_month)}<span className="sr-only"> of live voice</span></span>
                      </button>
                      <RowMenu label={`More for ${student.name}`} className="mt-2.5 lg:mt-0" items={[
                        { label: 'Open', icon: UserRound, onSelect: () => setOpen({ student, blocking: false }) },
                        student.paused
                          ? { label: 'Turn AI back on', icon: Play, onSelect: () => void quick(() => setPaused(student.id, false), `AI is back on for ${student.name}`) }
                          : { label: 'Pause AI', icon: Pause, onSelect: () => void quick(() => setPaused(student.id, true), `AI is paused for ${student.name}`) },
                        ...(student.blocked_at ? [{ label: 'Unblock', icon: CircleCheck, onSelect: () => void unblock(student) }]
                          : student.admin ? [] : [{ label: 'Block', icon: Ban, danger: true, onSelect: () => setOpen({ student, blocking: true }) }]),
                      ]} />
                    </li>
                  ))}
                </ul>
              </>
            )}
      {found && found.pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-1">
          <IconButton label="Previous page" icon={ChevronLeft} disabled={query.page <= 1} onClick={() => setQuery({ ...query, page: query.page - 1 })} />
          <span className="px-2 tabular-nums">{query.page} of {found.pages}</span>
          <IconButton label="Next page" icon={ChevronRight} disabled={query.page >= found.pages} onClick={() => setQuery({ ...query, page: query.page + 1 })} />
        </div>
      )}
      {open && (
        <StudentDialog student={open.student} blocking={open.blocking} defaultDaily={defaultDaily} onClose={() => setOpen(null)} onChange={changed} onDeleted={() => { setOpen(null); changed(); }} />
      )}
    </Card>
  );
};
