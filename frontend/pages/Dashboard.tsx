import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, Plus, Search } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { LikelyTopics, PlannerStages, RecentNotes, RecentScores } from '../components/ComingUp';
import { Button, Card, EmptyState, Figures, Input } from '../components/UIComponents';
import { useOwlSays } from '../hooks/useOwlSays';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { DashboardData, fetchDashboard, lastDashboard } from '../services/dashboardService';
import { daysUntil, formatDue, readSubjectList, studyStreak } from '../services/studyStore';
import { isAccountSubjectId } from '../services/workspaceService';
import { AddSubject } from './dashboard/AddSubject';
import { NextUp } from './dashboard/NextUp';
import { StartScreen } from './dashboard/StartScreen';
import { SubjectRow } from './dashboard/SubjectRow';
import { Today, TodayItem } from './dashboard/Today';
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

const localQuizzes = (id: string) => readSubjectList<{ score: number; total: number }>('quizzes', id);

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { subjects: unsorted, status, retry, add, remove, addSamples } = useSubjects();
  const progress = useSubjectProgress();
  const [server, setServer] = useState<DashboardData | null>(() => lastDashboard() ?? null);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  const loadServer = () => { fetchDashboard().then(setServer).catch(() => setServer(null)); };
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

  const today: TodayItem[] = [];
  if (nextExam && examDays! <= 14) today.push({
    key: 'exam', title: examDays === 0 ? `${nextExam.name} exam is today` : `${nextExam.name} exam in ${plural(examDays!, 'day')}`,
    detail: 'Try a timed exam', action: 'Timed exam', go: () => open(nextExam.id, 'exam'),
  });
  for (const { subject, count } of due.slice(0, MOST_SUBJECTS)) today.push({
    key: `cards-${subject.id}`, title: `${plural(count, 'flashcard')} due`, detail: subject.name, action: 'Review', go: () => open(subject.id, 'flashcards'),
  });
  for (const { subject, count } of weak.slice(0, MOST_SUBJECTS)) today.push({
    key: `weak-${subject.id}`, title: `${plural(count, 'weak topic')} to go over`, detail: subject.name, action: 'Go over', go: () => open(subject.id, 'weak-topics'),
  });
  for (const reminder of server?.upcoming_reminders?.slice(0, 3) ?? []) {
    const about = subjects.find(s => s.name === reminder.subject_name);
    today.push({
      key: reminder.id, title: reminder.message, detail: ['Reminder', formatDue(reminder.due_at), reminder.subject_name].filter(Boolean).join(', '),
      action: 'Open', go: () => (about ? open(about.id, 'reminders') : navigate('/planner?tab=reminders')),
    });
  }
  if (!today.length && withNotes) today.push({
    key: 'start', title: 'Make a quiz from your notes', detail: withNotes.name, action: 'Start', go: () => open(withNotes.id, 'quiz'),
  });

  const figures = [
    { label: 'Day streak', value: Math.max(studyStreak(), server?.streak_days ?? 0) },
    { label: 'Cards learned', value: (server?.cards_learned ?? 0) + subjects.filter(s => !isAccountSubjectId(s.id)).reduce((total, s) => total + readSubjectList<{ mastered: boolean }>('cards', s.id).filter(card => card.mastered).length, 0) },
    { label: 'Quizzes taken', value: (server?.quizzes_taken ?? 0) + subjects.filter(s => !isAccountSubjectId(s.id)).reduce((total, s) => total + localQuizzes(s.id).length, 0) },
  ];

  const any = subjects.length > 0;

  return (
    <AppShell
      title={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}
      note={any && `${plural(subjects.length, 'subject')}${examDays === null ? '' : examDays === 0 ? ', exam today' : `, next exam in ${plural(examDays, 'day')}`}`}
      actions={any && <div className="flex w-full gap-3 sm:w-auto">
        <div className="relative min-w-0 flex-1 sm:w-48 sm:flex-none xl:w-56">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2" strokeWidth={1.75} aria-hidden="true" />
          <Input type="search" placeholder="Search subjects" aria-label="Search subjects" value={search} onChange={e => setSearch(e.target.value)} className="bg-line pl-11 pr-2" />
        </div>
        <Button icon={Plus} onClick={() => setAdding(true)}>New subject</Button>
      </div>}
    >
      {any ? <>
        {upNext && <NextUp topic={upNext.next!} subject={upNext.name} onPractise={() => open(upNext.id, 'quiz', upNext.next!)} />}

        {today.length > 0 && <Today items={today} />}

        <h2 className="mb-4 mt-10">Your subjects</h2>
        <Card className="py-0 lg:py-1.5" role="region" aria-label="Subjects">
          {shown.length ? shown.map(subject => (
            <SubjectRow
              key={subject.id}
              subject={subject}
              progress={progress.byId[subject.id]}
              waiting={!progress.ready && status !== 'failed' && isAccountSubjectId(subject.id)}
              lastQuiz={localQuizzes(subject.id)[0] ?? server?.recent_quiz_scores?.find(q => q.subject_name === subject.name)}
              onDelete={() => remove(subject)}
            />
          )) : <p className="py-12 text-center text-muted [overflow-wrap:anywhere]">No subjects match “{search}”</p>}
        </Card>

        {/* Nice to know, not needed to start studying: one press away. */}
        {server && (
          <details className="group/more mt-8">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-full bg-panel py-3 pl-6 pr-5 font-medium [&::-webkit-details-marker]:hidden">
              Scores, predictions and recent notes<ChevronDown className="h-5 w-5 transition-transform group-open/more:rotate-180" strokeWidth={1.75} aria-hidden="true" />
            </summary>
            <Figures className="mt-8" items={figures} />
            <div className="mt-12 grid gap-x-16 gap-y-12 xl:grid-cols-2">
              <LikelyTopics predictions={server.top_predictions} />
              <RecentScores scores={server.recent_quiz_scores ?? []} />
              <PlannerStages tasks={server.tasks} />
              <RecentNotes documents={server.recent_documents} />
            </div>
          </details>
        )}
      </> : status === 'loading' ? (
        <Card role="status" aria-label="Loading your subjects" className="grid gap-12 py-8 lg:py-10">
          {[0, 1, 2].map(i => <div key={i} className="h-[60px] rounded-full bg-field" />)}
        </Card>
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
