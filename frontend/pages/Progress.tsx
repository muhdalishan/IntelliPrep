import React, { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Disclosure } from '../components/Disclosure';
import { Button, Card, EmptyState, Select, Working } from '../components/UIComponents';
import { RowsSkeleton } from '../components/Skeleton';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { SubjectMastery } from '../services/masteryService';
import { Chapters } from './progress/Chapters';
import { Pathway } from './progress/Pathway';
import { Numbers, Standing } from './progress/Standing';
import { useMastery } from './progress/useMastery';
import { StudioTool, WeakTopics } from './progress/WeakTopics';

// What the app knows about the student, per subject: how ready they are, what to do next, and
// every chapter and topic. Built from the quiz and timed-exam answers the server has checked.

const TOP = 'grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[320px_minmax(0,1fr)]';

const Placeholder: React.FC = () => (
  <div role="status" aria-label="Loading your progress" className="grid gap-4">
    <div className={TOP}>
      <Card className="grid h-[360px] place-items-center"><div className="h-[200px] w-[200px] rounded-full border-[10px] border-hollow/25" /></Card>
      <Card><RowsSkeleton label="Loading your next steps" rows={4} /></Card>
    </div>
    <Card className="h-28" />
  </div>
);

const Subject: React.FC<{ subject: SubjectMastery; daysLeft: number | null; mapping: boolean; onMap: () => void; showWeak: boolean }> = ({ subject, daysLeft, mapping, onMap, showWeak }) => {
  const navigate = useNavigate();
  const openStudio = (tool: StudioTool, topic?: string) =>
    navigate(`/subject/${subject.subject_id}?pane=studio&tool=${tool}${topic ? `&focus=${encodeURIComponent(topic)}` : ''}`);
  const openNotes = () => navigate(`/subject/${subject.subject_id}?pane=sources`);
  const practice = (topic: string) => openStudio('quiz', topic);
  const { profile, chapters } = subject;

  // A link to the weak topics opens them and brings them into view. Only the page itself is scrolled:
  // scrollIntoView would also push the phone's bottom bar up.
  const weak = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = weak.current, page = box?.closest('main');
    if (showWeak && box && page) page.scrollTop += box.getBoundingClientRect().top - page.getBoundingClientRect().top;
  }, [showWeak]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {chapters.length > 0 ? (
        <>
          <div className={TOP}>
            <Standing subject={subject} daysLeft={daysLeft} />
            <Pathway steps={subject.pathway} answered={profile.answered} onPractise={practice} />
          </div>
          <Numbers profile={profile} />
          <Chapters subject={subject} mapping={mapping} onMap={onMap} onPractise={practice} />
        </>
      ) : mapping ? <Card><Working title="Reading your notes" note="Splitting them into chapters and topics" /></Card>
        : subject.has_notes ? <Card><EmptyState title="No chapters yet" note="They come from your notes" action={<Button onClick={onMap}>Map from notes</Button>} /></Card>
          : <Card><EmptyState title="Add your notes to begin" note="Your chapters come from them, and quizzes show how well you know each one" action={<Button onClick={openNotes}>Add notes</Button>} /></Card>}
      <div ref={weak} className="mt-2 px-1 lg:mb-20">
        <Disclosure label="Weak topics" defaultOpen={showWeak}><WeakTopics subjectId={subject.subject_id} onStudio={openStudio} /></Disclosure>
      </div>
    </div>
  );
};

export const Progress: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { subjects, subject, error, load, map, mapping } = useMastery(params.get('subject'));
  const { byId } = useSubjectProgress();
  const showWeak = params.get('view') === 'weak';
  return (
    <AppShell title="Progress" actions={subject && <>
      {subjects && subjects.length > 1 && (
        <Select aria-label="Subject" className="flex-1 sm:w-60 sm:flex-none" value={subject.subject_id} onChange={e => setParams({ subject: e.target.value })}>
          {subjects.map(s => <option key={s.subject_id} value={s.subject_id}>{s.name}</option>)}
        </Select>
      )}
      <Button variant="secondary" onClick={() => navigate(`/subject/${subject.subject_id}?tab=exam`)}>Mock exam</Button>
    </>} note={subjects?.length === 1 ? subjects[0].name : undefined}>
      {!subjects && !error && <Placeholder />}
      {!subjects && error && <Card><EmptyState pose="oops" title="Couldn't load your progress" note={error} action={<Button onClick={load}>Try again</Button>} /></Card>}
      {subjects && error && <p role="alert" className="mb-5 text-danger">{error}</p>}
      {subjects?.length === 0 && <Card><EmptyState title="Start with a subject" note="Every quiz and mock exam you take counts here" action={<Button onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>} /></Card>}
      {subject && (
        <Subject key={subject.subject_id} subject={subject} daysLeft={byId[subject.subject_id]?.daysLeft ?? null} mapping={mapping} onMap={() => map(subject.subject_id)} showWeak={showWeak} />
      )}
    </AppShell>
  );
};
