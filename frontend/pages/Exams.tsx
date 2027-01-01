import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Plus } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Badge, Button, Card, EmptyState, ProgressBar } from '../components/UIComponents';
import { SUBJECTS_CHANGED } from '../hooks/useAllSubjects';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { daysUntil } from '../services/studyStore';
import { lastAccountSubjects, listAccountSubjects, toSubject } from '../services/workspaceService';
import { Subject } from '../types';

type ExamSubject = Subject & { owned?: boolean };

const readLocalSubjects = (): ExamSubject[] => {
  try { return JSON.parse(localStorage.getItem('prep_subjects') || '[]'); } catch { return []; }
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const countdownText = (days: number | null) => {
  if (days === null) return { label: 'No exam date', tone: 'quiet' as const };
  if (days < 0) return { label: 'Exam done', tone: 'quiet' as const };
  if (days === 0) return { label: 'Exam today', tone: 'here' as const };
  if (days === 1) return { label: 'Tomorrow', tone: 'here' as const };
  return { label: `${days} days left`, tone: days <= 14 ? ('here' as const) : ('quiet' as const) };
};

const formatDate = (iso?: string) => {
  if (!iso) return null;
  const parsed = new Date(`${iso.slice(0, 10)}T00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

/** Cross-subject Exams hub: upcoming papers, readiness, and quick jumps to mock exams, past papers, and predictions. */
export const Exams: React.FC = () => {
  const navigate = useNavigate();
  const [local, setLocal] = useState<ExamSubject[]>(readLocalSubjects);
  const [remote, setRemote] = useState<ExamSubject[]>(() => (lastAccountSubjects() ?? []).map(toSubject));
  const [ready, setReady] = useState(() => lastAccountSubjects() !== undefined);
  const { byId } = useSubjectProgress();

  useEffect(() => {
    const load = () => {
      setLocal(readLocalSubjects());
      listAccountSubjects()
        .then(list => setRemote(list.map(toSubject)))
        .catch(() => {})
        .finally(() => setReady(true));
    };
    load();
    window.addEventListener(SUBJECTS_CHANGED, load);
    return () => window.removeEventListener(SUBJECTS_CHANGED, load);
  }, []);

  const subjects = useMemo(
    () => [...local, ...remote.filter(r => !local.some(l => l.id === r.id))],
    [local, remote],
  );

  const sorted = [...subjects].sort((a, b) => {
    const rank = (d: number | null) => (d === null ? Infinity : d < 0 ? 1_000_000 + Math.abs(d) : d);
    return rank(daysUntil(a.examDate)) - rank(daysUntil(b.examDate));
  });

  const upcoming = sorted.filter(s => {
    const d = daysUntil(s.examDate);
    return d !== null && d >= 0;
  });
  const soonest = upcoming.length ? daysUntil(upcoming[0].examDate) : null;
  const note = !ready || !subjects.length
    ? undefined
    : upcoming.length
      ? `${plural(upcoming.length, 'upcoming exam')}${soonest === 0 ? ', next is today' : soonest === 1 ? ', next is tomorrow' : `, next in ${plural(soonest!, 'day')}`}`
      : 'Set exam dates inside any subject to track countdowns';

  const openExam = (id: string, tab: 'mock' | 'papers' | 'predictions') => navigate(`/subject/${id}/exams?tab=${tab}`);

  return (
    <AppShell
      title="Exams"
      note={note}
      actions={subjects.length > 0 && <Button variant="secondary" icon={Plus} onClick={() => navigate('/dashboard?new=1')}>New subject</Button>}
    >
      {!ready && !subjects.length ? (
        <div role="status" aria-label="Loading exams" className="grid gap-4">
          {[0, 1, 2].map(i => <div key={i} className="h-36 animate-pulse rounded-panel bg-panel" />)}
        </div>
      ) : !subjects.length ? (
        <Card>
          <EmptyState
            pose="pointing"
            title="No exams yet"
            note="Add a subject and set its exam date to unlock timed mock exams, adaptive exams, past papers, and likely exam topics."
            action={<Button icon={Plus} onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4">
          {sorted.map(subject => {
            const days = daysUntil(subject.examDate);
            const badge = countdownText(days);
            const dateLabel = formatDate(subject.examDate);
            const progress = byId[subject.id];
            const readiness = progress ? Math.round(progress.readiness) : null;
            const totalTopics = progress?.topics.length ?? 0;
            const weakCount = progress?.mastery?.counts.weak ?? 0;
            const testedCount = progress?.mastery
              ? totalTopics - (progress.mastery.counts.untested ?? 0)
              : 0;

            return (
              <Card key={subject.id} className="grid gap-5">
                <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-[24px] leading-tight [overflow-wrap:anywhere]">
                        <button
                          type="button"
                          className="text-left hover:underline hover:underline-offset-4"
                          onClick={() => openExam(subject.id, 'mock')}
                        >
                          {subject.name}
                        </button>
                      </h2>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[16px] text-muted">
                      <span>{dateLabel ? `Exam ${dateLabel}` : 'No exam date set'}</span>
                      {readiness !== null && totalTopics > 0 && (
                        <span>{readiness}% ready · {testedCount} of {totalTopics} tested{weakCount > 0 ? ` · ${plural(weakCount, 'weak topic')}` : ''}</span>
                      )}
                      {totalTopics === 0 && <span>Add notes in Studio to track readiness</span>}
                    </p>
                  </div>

                  {readiness !== null && totalTopics > 0 && (
                    <div className="flex w-full max-w-[200px] items-center gap-3">
                      <ProgressBar value={readiness} label={`${subject.name} readiness`} className="flex-1" />
                      <span className="shrink-0 text-[18px] font-medium tabular-nums">{readiness}%</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <Button size="sm" onClick={() => openExam(subject.id, 'mock')}>Mock exam</Button>
                  <Button size="sm" variant="secondary" onClick={() => openExam(subject.id, 'papers')}>Past papers</Button>
                  <Button size="sm" variant="secondary" onClick={() => openExam(subject.id, 'predictions')}>Likely topics</Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="sm:ml-auto"
                    onClick={() => navigate(`/subject/${subject.id}`)}
                  >
                    Notes &amp; Studio<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
};
