import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, EmptyState, IconButton, Input, Select, TabBar } from '../../components/UIComponents';
import { getStudents, Show, Sort, Student, StudentPage } from '../../services/adminService';
import { count } from './DailyUse';
import { StudentDialog } from './StudentDialog';

const Photo: React.FC<{ student: Student }> = ({ student }) => (
  <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-field font-medium" aria-hidden="true">
    {student.avatar_url ? <img src={student.avatar_url} alt="" className="h-full w-full object-cover" /> : student.name.charAt(0).toUpperCase()}
  </span>
);

/** Today's use against the daily amount; orange once it has run out. */
const Used: React.FC<{ student: Student }> = ({ student }) => {
  const share = student.daily_credits ? Math.min(1, student.used_today / student.daily_credits) : 1;
  return (
    <span className="block w-full sm:w-56">
      <span className="flex justify-between text-[16px] tabular-nums"><span>{count(student.used_today)} of {count(student.daily_credits)}</span>{student.bonus_credits > 0 && <span className="text-muted">{count(student.bonus_credits)} extra</span>}</span>
      <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-field"><span className={share >= 1 ? 'block h-full rounded-full bg-here' : 'block h-full rounded-full bg-mid'} style={{ width: `${share * 100}%` }} /></span>
    </span>
  );
};

const NOTHING: Record<Show, string> = { all: 'No students yet', custom: 'Everyone is on the default', paused: 'Nobody is paused', admins: 'No admins yet' };

export const Students: React.FC<{ defaultDaily: number; onChange: () => void }> = ({ defaultDaily, onChange }) => {
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState<{ search: string; show: Show; sort: Sort; page: number }>({ search: '', show: 'all', sort: 'usage', page: 1 });
  const [found, setFound] = useState<StudentPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Student | null>(null);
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

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto">Students{found && <span className="ml-2 text-muted">{count(found.total)}</span>}</h2>
        <Input type="search" aria-label="Search students" placeholder="Name or email" value={typed} onChange={e => setTyped(e.target.value)} className="w-full sm:w-64" />
        <Select aria-label="Sort by" value={query.sort} onChange={e => setQuery({ ...query, sort: e.target.value as Sort, page: 1 })}>
          <option value="usage">Most used today</option><option value="newest">Newest</option><option value="name">Name</option>
        </Select>
      </div>
      <TabBar<Show> size="sm" label="Which students" className="mb-3" value={query.show} onChange={show => setQuery({ ...query, show, page: 1 })}
        items={[{ id: 'all', label: 'Everyone' }, { id: 'custom', label: 'Own amount' }, { id: 'paused', label: 'Paused' }, { id: 'admins', label: 'Admins' }]} />
      {failed ? <EmptyState pose="oops" title="Couldn’t load students" action={<Button onClick={load}>Try again</Button>} />
        : !found ? <div role="status" aria-label="Loading students" className="h-72" />
          : !found.students.length ? <EmptyState title={query.search ? `Nobody matches “${query.search}”` : NOTHING[query.show]} />
            : (
              <ul>
                {found.students.map(student => (
                  <li key={student.id} className="border-t border-line first:border-0">
                    <button type="button" onClick={() => setOpen(student)} aria-label={`Open ${student.name}`} className="-mx-3 flex w-[calc(100%+1.5rem)] flex-wrap items-center gap-x-4 gap-y-3 rounded-card px-3 py-3.5 text-left transition-colors hover:bg-field/60">
                      <Photo student={student} />
                      <span className="min-w-0 flex-1 basis-40">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="truncate font-medium">{student.name}</span>{student.admin && <Badge>Admin</Badge>}{student.paused && <Badge tone="here">Paused</Badge>}</span>
                        <span className="block truncate text-[16px] text-muted">{student.email}</span>
                      </span>
                      <span className="hidden w-32 text-[16px] text-muted xl:block">{count(student.used_week)} this week</span>
                      <Used student={student} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
      {found && found.pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-1">
          <IconButton label="Previous page" icon={ChevronLeft} disabled={query.page <= 1} onClick={() => setQuery({ ...query, page: query.page - 1 })} />
          <span className="px-2 tabular-nums">{query.page} of {found.pages}</span>
          <IconButton label="Next page" icon={ChevronRight} disabled={query.page >= found.pages} onClick={() => setQuery({ ...query, page: query.page + 1 })} />
        </div>
      )}
      {open && (
        <StudentDialog student={open} defaultDaily={defaultDaily} onClose={() => setOpen(null)}
          onChange={next => { setFound(f => f && { ...f, students: f.students.map(s => (s.id === next.id ? next : s)) }); onChange(); }} />
      )}
    </Card>
  );
};
