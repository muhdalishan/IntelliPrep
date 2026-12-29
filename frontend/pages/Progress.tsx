import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Button, Card, EmptyState, Figures, TabBar, Working } from '../components/UIComponents';
import { useOwlSays } from '../hooks/useOwlSays';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { StudentProfile, SubjectMastery } from '../services/masteryService';
import { pct } from './progress/actions';
import { Chapters } from './progress/Chapters';
import { Pathway } from './progress/Pathway';
import { Standing, WeakAndStrong } from './progress/Standing';
import { useMastery } from './progress/useMastery';

// What the app knows about the student, per subject: how ready they are, what to do next, and
// every chapter and topic. Built from the quiz and timed-exam answers the server has checked.

const EXAM_SOON = 14;

const Percent: React.FC<{ share: number | null }> = ({ share }) => (share === null ? <>–</> : <span>{Math.round(share * 100)}<span className="text-[.6em]">%</span></span>);

const figuresOf = ({ answered, accuracy, accuracy_this_week: now, accuracy_last_week: before }: StudentProfile) => {
  const change = now !== null && before !== null ? Math.round((now - before) * 100) : 0;
  return [
    { value: answered, label: answered === 1 ? 'Question answered' : 'Questions answered' },
    { value: <Percent share={answered ? accuracy : null} />, label: 'Right so far' },
    { value: <Percent share={now} />, label: `Right this week${change ? `, ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}` : ''}` },
    { value: <Percent share={before} />, label: 'Right last week' },
  ];
};

const Placeholder: React.FC = () => (
  <div role="status" aria-label="Loading your progress">
    <div className="mb-5 h-14 w-3/5 rounded-full bg-tube" />
    <div className="flex h-[340px] items-end rounded-panel bg-panel p-5 lg:p-8"><div className="h-[76px] w-full rounded-full bg-tube" /></div>
  </div>
);

const Subject: React.FC<{ subject: SubjectMastery; daysLeft: number | null; mapping: boolean; onMap: () => void }> = ({ subject, daysLeft, mapping, onMap }) => {
  const navigate = useNavigate();
  const open = (query: string) => navigate(`/subject/${subject.subject_id}?${query}`);
  const practise = (topic: string) => open(`tab=quiz&focus=${encodeURIComponent(topic)}`);
  const { profile, chapters } = subject;

  useOwlSays(subject.has_outline && subject.outline_stale ? {
    pose: 'reading', text: "Your newest notes aren't in the chapters yet", action: { label: 'Add them', run: onMap },
  } : profile.answered > 0 && daysLeft !== null && daysLeft >= 0 && daysLeft <= EXAM_SOON ? {
    pose: 'pointing', text: `Try a timed exam before the real ${subject.name} paper`, action: { label: 'Start', run: () => open('tab=exam') },
  } : null);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:gap-14">
      <Standing subject={subject} daysLeft={daysLeft} />
      {chapters.length > 0 ? (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <Pathway steps={subject.pathway} answered={profile.answered} onPractise={practise} />
            <Chapters subject={subject} mapping={mapping} onMap={onMap} onPractise={practise} />
          </div>
          <WeakAndStrong subject={subject} onPractise={practise} />
          <Figures items={figuresOf(profile)} />
        </>
      ) : mapping ? <Card><Working title="Reading your notes" note="Splitting them into chapters and topics" /></Card>
        : subject.has_notes ? <Card><EmptyState title="No chapters yet" note="They come from your notes" action={<Button onClick={onMap}>Map from notes</Button>} /></Card>
          : <Card><EmptyState title="Add your notes to begin" note="Your chapters come from them, and quizzes show how well you know each one" action={<Button onClick={() => open('tab=upload')}>Add notes</Button>} /></Card>}
    </div>
  );
};

export const Progress: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { subjects, subject, error, load, map, mapping } = useMastery(params.get('subject'));
  const { byId } = useSubjectProgress();
  return (
    <AppShell title="My progress">
      {!subjects && !error && <Placeholder />}
      {!subjects && error && <Card><EmptyState pose="oops" title="Couldn't load your progress" note={error} action={<Button onClick={load}>Try again</Button>} /></Card>}
      {subjects && error && <p role="alert" className="mb-5 text-danger">{error}</p>}
      {subjects?.length === 0 && <Card><EmptyState title="Start with a subject" note="Every quiz you take in it counts here" action={<Button onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>} /></Card>}
      {subjects && subject && (
        <>
          {subjects.length > 1 && (
            <TabBar label="Subjects" className="mb-5" value={subject.subject_id} onChange={id => setParams({ subject: id })} items={subjects.map(s => ({
              id: s.subject_id, label: <><span className="max-w-[14em] truncate">{s.name}</span><span className="tabular-nums">{pct(s.readiness)}</span></>,
            }))} />
          )}
          <Subject key={subject.subject_id} subject={subject} daysLeft={byId[subject.subject_id]?.daysLeft ?? null} mapping={mapping} onMap={() => map(subject.subject_id)} />
        </>
      )}
    </AppShell>
  );
};
