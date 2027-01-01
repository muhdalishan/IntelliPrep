import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { LikelyTopics, PlannerStages, RecentNotes, RecentScores } from '../components/ComingUp';
import { Disclosure } from '../components/Disclosure';
import { Button, Card, EmptyState, Figures, Input } from '../components/UIComponents';
import { useOwlSays } from '../hooks/useOwlSays';
import { useFreshTopics } from '../hooks/useFreshTopics';
import { studyNext, useSubjectProgress } from '../hooks/useSubjectProgress';
import { DashboardData, fetchDashboard, lastDashboard } from '../services/dashboardService';
import { daysUntil, formatDue, readSubjectList, studyStreak } from '../services/studyStore';
import { isAccountSubjectId } from '../services/workspaceService';
import { AddSubject } from './dashboard/AddSubject';
import { Focus } from './dashboard/Focus';
import { ListItem, ShortList } from './dashboard/ShortList';
import { FocusSkeleton, HomeSkeleton, ListSkeleton } from './dashboard/Skeletons';
import { StartScreen } from './dashboard/StartScreen';
import { SubjectCard } from './dashboard/SubjectCard';
import { DashboardSubject, useSubjects } from './dashboard/useSubjects';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Soonest exam first; subjects without a coming exam go last. */
const byExam = (a: DashboardSubject, b: DashboardSubject) => {
  const days = (s: DashboardSubject) => { const d = daysUntil(s.examDate); return d === null || d < 0 ? Infinity : d; };
  const [x, y] = [days(a), days(b)];
  return x === y ? 0 : x - y;
};

/** Today stays short: the subjects with the most to do. */
const MOST_SUBJECTS = 2;
/** With fewer subjects than this, they are all in view and a search box only adds clutter. */
const SEARCH_FROM = 7;

const examIn = (days: number | null) => (days === null || days < 0 ? null : days === 0 ? 'exam today' : `exam in ${plural(days, 'day')}`);

const localQuizzes = (id: string) => readSubjectList<{ score: number; total: number }>('quizzes', id);

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { subjects: unsorted, status, retry, add, remove, addSamples } = useSubjects();
  const progress = useSubjectProgress();
  const [server, setServer] = useState<DashboardData | null>(() => lastDashboard() ?? null);
  const [asking, setAsking] = useState(() => !lastDashboard());
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  const loadServer = () => { fetchDashboard().then(setServer).catch(() => setServer(null)).finally(() => setAsking(false)); };
  useEffect(loadServer, []);

  // The sidebar's + opens the new-subject form here.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('new') === '1') { setAdding(true); setParams({}, { replace: true }); }
  }, [params, setParams]);

  const subjects = [...unsorted].sort(byExam);
  const shown = subjects.filter(s => s.name.toLowerCase().includes(search.trim().toLowerCase()));
  const open = (id: string, tab: string, focus?: string) => navigate(`/subject/${id}?tab=${tab}${focus ? `&focus=${encodeURIComponent(focus)}` : ''}`);

  const nextExam = subjects.find(s => (daysUntil(s.examDate) ?? -1) >= 0);
  const examDays = nextExam ? daysUntil(nextExam.examDate)! : null;
  const upNext = subjects.map(s => progress.byId[s.id]).find(p => p?.next);
  // Notes added since its topics were read belong in what is shown here.
  useFreshTopics(upNext?.id ?? null);
  const needsNotes = progress.ready && !upNext ? subjects.find(s => !progress.byId[s.id]?.mastery?.has_notes) : undefined;

  // The page already says what is next, so the owl only speaks up when something is missing.
  useOwlSays(needsNotes ? { pose: 'reading', text: `Add your notes for ${needsNotes.name} and its topics line up here`, action: { label: 'Add notes', run: () => open(needsNotes.id, 'upload') } }
    : null);

  // Counted per subject, so each line opens the subject the cards or topics are really in.
  const inSubject = (counts: { subject_id: string; count: number }[] = []) =>
    counts.flatMap(({ subject_id, count }) => { const subject = subjects.find(s => s.id === subject_id); return subject ? [{ subject, count }] : []; });
  const due = inSubject(server?.cards_due_by_subject);
  const weak = [...inSubject(server?.weak_topics_by_subject),
    ...subjects.filter(s => !isAccountSubjectId(s.id)).map(subject => ({ subject, count: readSubjectList('weak', subject.id).length })).filter(w => w.count)];
  const withNotes = subjects.find(s => progress.byId[s.id]?.mastery?.has_notes);

  const reminders = (server?.upcoming_reminders ?? []).map((reminder): ListItem => {
    const about = subjects.find(s => s.name === reminder.subject_name);
    return {
      key: reminder.id, title: reminder.message, detail: [formatDue(reminder.due_at), reminder.subject_name].filter(Boolean).join(', '),
      go: () => navigate(`/planner?tab=reminders${about ? `&subject=${about.id}` : ''}`), urgent: (daysUntil(reminder.due_at) ?? 1) <= 0,
    };
  });
  const today: ListItem[] = [];
  if (nextExam && examDays! <= 14) today.push({
    key: 'exam', title: examDays === 0 ? 'Your exam is today' : 'Try a timed exam', detail: nextExam.name, go: () => open(nextExam.id, 'exam'),
  });
  for (const { subject, count } of due.slice(0, MOST_SUBJECTS)) today.push({
    key: `cards-${subject.id}`, title: `Review ${plural(count, 'flashcard')}`, detail: subject.name, go: () => open(subject.id, 'flashcards'),
  });
  for (const { subject, count } of weak.slice(0, MOST_SUBJECTS)) today.push({
    key: `weak-${subject.id}`, title: `Go over ${plural(count, 'weak topic')}`, detail: subject.name, go: () => open(subject.id, 'weak-topics'),
  });
  if (!today.length && withNotes) today.push({
    key: 'start', title: 'Make a quiz from your notes', detail: withNotes.name, go: () => open(withNotes.id, 'quiz'),
  });

  const figures = [
    { label: 'Day streak', value: Math.max(studyStreak(), server?.streak_days ?? 0) },
    { label: 'Cards learned', value: (server?.cards_learned ?? 0) + subjects.filter(s => !isAccountSubjectId(s.id)).reduce((total, s) => total + readSubjectList<{ mastered: boolean }>('cards', s.id).filter(card => card.mastered).length, 0) },
    { label: 'Quizzes taken', value: (server?.quizzes_taken ?? 0) + subjects.filter(s => !isAccountSubjectId(s.id)).reduce((total, s) => total + localQuizzes(s.id).length, 0) },
  ];

  const any = subjects.length > 0;
  const measuring = !progress.ready && status !== 'failed' && subjects.some(s => isAccountSubjectId(s.id));

  return (
    <AppShell title={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}>
      {any ? <>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          {measuring && <div className="lg:col-span-2"><FocusSkeleton /></div>}
          {upNext && <div className="lg:col-span-2"><Focus topic={upNext.next!} subject={upNext.name} exam={examIn(upNext.daysLeft)} choices={upNext.choices} onChoose={topic => studyNext(upNext.id, topic)} onPractise={() => open(upNext.id, 'quiz', upNext.next!)} /></div>}
          {asking ? <><ListSkeleton title="Reminders" rows={3} /><ListSkeleton title="To do today" rows={3} /></> : <>
          <ShortList title="Reminders" className={today.length ? undefined : 'lg:col-span-2'} items={reminders} empty="Nothing coming up"
            action={<Button variant="ghost" size="sm" icon={Plus} className="-mr-3.5" aria-label="Add a reminder" onClick={() => navigate('/planner?tab=reminders')}>Add</Button>} />
          {today.length > 0 && <ShortList title="To do today" items={today} />}
          </>}
        </div>

        <div className="mb-3 mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h2>Your subjects</h2>
          <Button variant="ghost" size="sm" icon={Plus} className="-mr-3.5" onClick={() => setAdding(true)}>New subject</Button>
        </div>
        {subjects.length >= SEARCH_FROM && (
          <div className="relative mb-3 sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden="true" />
            <Input type="search" placeholder="Search subjects" aria-label="Search subjects" value={search} onChange={e => setSearch(e.target.value)} className="pl-10 pr-2" />
          </div>
        )}
        {shown.length ? (
          <div role="region" aria-label="Subjects" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-4">
            {shown.map(subject => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                progress={progress.byId[subject.id]}
                waiting={measuring && isAccountSubjectId(subject.id)}
                onDelete={() => remove(subject)}
              />
            ))}
          </div>
        ) : <p className="py-12 text-center text-muted [overflow-wrap:anywhere]">No subjects match “{search}”</p>}

        {/* Nice to know, not needed to start studying: one press away. The owl stands in the space below. */}
        {server && (
          <Disclosure label="Scores, predictions and recent notes" className="mt-6 lg:mb-20">
            <Figures className="mt-4" items={figures} />
            <div className="mt-10 grid gap-x-16 gap-y-10 xl:grid-cols-2">
              <LikelyTopics predictions={server.top_predictions} />
              <RecentScores scores={server.recent_quiz_scores ?? []} />
              <PlannerStages tasks={server.tasks} />
              <RecentNotes documents={server.recent_documents} />
            </div>
          </Disclosure>
        )}
      </> : status === 'loading' ? (
        <HomeSkeleton />
      ) : status === 'failed' ? (
        <Card><EmptyState pose="oops" title="Couldn't load your subjects" note="Check your connection and try again" action={<>
          <Button onClick={() => { retry(); loadServer(); }}>Try again</Button>
          <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>New subject</Button>
        </>} /></Card>
      ) : <StartScreen name={(localStorage.getItem('userName') || 'there').split(' ')[0]} onAdd={() => setAdding(true)} onSamples={addSamples} />}

      {adding && <AddSubject onAdd={add} onClose={() => setAdding(false)} />}
    </AppShell>
  );
};
