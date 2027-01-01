import React from 'react';
import { Check } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { TopicVideos } from '../components/TopicVideos';
import { Button, Card, EmptyState, Figures, IconButton, SectionHead, TabBar, Working } from '../components/UIComponents';
import { useOwlSays } from '../hooks/useOwlSays';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { useWeakTopics, WeakItem } from '../hooks/useWeakTopics';
import { StudentProfile, SubjectMastery } from '../services/masteryService';
import { isAccountSubjectId } from '../services/workspaceService';
import { askNova, pct } from './progress/actions';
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

const ORIGIN_LABEL: Record<WeakItem['origin'], string> = { quiz: 'From a quiz', flashcard: 'From a flashcard', exam: 'From an exam', manual: 'Added by you' };

const weakHistory = ({ origin, misses, date }: WeakItem) =>
  misses ? `${ORIGIN_LABEL[origin]}, missed ${misses === 1 ? 'once' : `${misses} times`}, last ${date}` : `${ORIGIN_LABEL[origin]}, ${date === 'Just now' ? 'just now' : date}`;

const WeakTopicsSection: React.FC<{ subjectId: string; onStudio: (tool: 'flashcards' | 'summary' | 'quiz', topic?: string) => void; onMockExam: () => void }> = ({ subjectId, onStudio, onMockExam }) => {
  const weak = useWeakTopics(subjectId, isAccountSubjectId(subjectId));
  return (
    <Card id="weak-topics">
      <SectionHead
        title={weak.topics.length ? `Weak topics (${weak.topics.length})` : 'Weak topics'}
        note="Three right answers in a row clear a topic. Review straight in Studio or test yourself in Exams."
        action={<Button size="sm" variant="secondary" onClick={onMockExam}>Mock exam</Button>}
      />
      {!weak.topics.length ? (
        <EmptyState
          pose="celebrating"
          title="No weak topics right now"
          note="Topics you miss in Studio quizzes or mock exams will appear here for focused review."
          action={<Button onClick={() => onStudio('quiz')}>Take a practice quiz</Button>}
        />
      ) : (
        <ul>
          {weak.topics.map(topic => (
            <li key={topic.id} className="border-t border-line py-5 first:border-0">
              <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                <div className="min-w-0 flex-1 basis-72">
                  <h3 className="text-[20px] [overflow-wrap:anywhere]">{topic.name}</h3>
                  <p className="mt-0.5 text-[16px] text-muted">{weakHistory(topic)}</p>
                  {topic.reviewIdea && <p className="mt-2 max-w-[40em] [overflow-wrap:anywhere]">{topic.reviewIdea}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => onStudio('quiz', topic.name)}>Practice quiz</Button>
                  <Button size="sm" variant="secondary" onClick={() => onStudio('flashcards', topic.name)}>Flashcards</Button>
                  <Button size="sm" variant="secondary" onClick={() => onStudio('summary', topic.name)}>Summary</Button>
                  <Button size="sm" variant="ghost" onClick={() => askNova(`Can you explain this weak area with a simple example: ${topic.name}`)}>Ask Nova</Button>
                  <IconButton size="sm" variant="secondary" icon={Check} label={`Mark ${topic.name} as learned`} onClick={() => weak.clear(topic.id)} />
                </div>
              </div>
              <TopicVideos topic={topic.name} className="mt-3" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

const Subject: React.FC<{ subject: SubjectMastery; daysLeft: number | null; mapping: boolean; onMap: () => void; view: 'overview' | 'weak'; onViewChange: (next: 'overview' | 'weak') => void }> = ({ subject, daysLeft, mapping, onMap, view, onViewChange }) => {
  const navigate = useNavigate();
  const openStudio = (tool: 'flashcards' | 'summary' | 'quiz', topic?: string) =>
    navigate(`/subject/${subject.subject_id}?pane=studio&tool=${tool}${topic ? `&focus=${encodeURIComponent(topic)}` : ''}`);
  const openNotes = () => navigate(`/subject/${subject.subject_id}?pane=sources`);
  const openExams = () => navigate(`/subject/${subject.subject_id}/exams?tab=mock`);
  const practice = (topic: string) => openStudio('quiz', topic);
  const { profile, chapters } = subject;

  useOwlSays(subject.has_outline && subject.outline_stale ? {
    pose: 'reading', text: "Your newest notes aren't in the chapters yet", action: { label: 'Add them', run: onMap },
  } : profile.answered > 0 && daysLeft !== null && daysLeft >= 0 && daysLeft <= EXAM_SOON ? {
    pose: 'pointing', text: `Try a mock exam before the real ${subject.name} paper`, action: { label: 'Open Exams', run: openExams },
  } : null);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:gap-12">
      <Standing subject={subject} daysLeft={daysLeft} />
      <TabBar<'overview' | 'weak'>
        size="sm"
        label="Progress view"
        value={view}
        onChange={onViewChange}
        items={[{ id: 'overview', label: 'Chapters & pathway' }, { id: 'weak', label: 'Weak topics' }]}
      />
      {view === 'weak' ? (
        <WeakTopicsSection subjectId={subject.subject_id} onStudio={openStudio} onMockExam={openExams} />
      ) : chapters.length > 0 ? (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <Pathway steps={subject.pathway} answered={profile.answered} onPractise={practice} />
            <Chapters subject={subject} mapping={mapping} onMap={onMap} onPractise={practice} />
          </div>
          <WeakAndStrong subject={subject} onPractise={practice} />
          <WeakTopicsSection subjectId={subject.subject_id} onStudio={openStudio} onMockExam={openExams} />
          <Figures items={figuresOf(profile)} />
        </>
      ) : mapping ? <Card><Working title="Reading your notes" note="Splitting them into chapters and topics" /></Card>
        : subject.has_notes ? <Card><EmptyState title="No chapters yet" note="They come from your notes" action={<Button onClick={onMap}>Map from notes</Button>} /></Card>
          : <Card><EmptyState title="Add your notes to begin" note="Your chapters come from them, and quizzes show how well you know each one" action={<Button onClick={openNotes}>Add notes</Button>} /></Card>}
    </div>
  );
};

export const Progress: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { subjects, subject, error, load, map, mapping } = useMastery(params.get('subject'));
  const { byId } = useSubjectProgress();
  const view = params.get('view') === 'weak' ? 'weak' : 'overview';
  const setView = (next: 'overview' | 'weak') => {
    setParams(prev => {
      const updated = new URLSearchParams(prev);
      if (next === 'weak') updated.set('view', 'weak');
      else updated.delete('view');
      return updated;
    }, { replace: true });
  };
  return (
    <AppShell title="Progress" actions={subject && <Button variant="secondary" onClick={() => navigate(`/subject/${subject.subject_id}/exams`)}>Open Exams</Button>}>
      {!subjects && !error && <Placeholder />}
      {!subjects && error && <Card><EmptyState pose="oops" title="Couldn't load your progress" note={error} action={<Button onClick={load}>Try again</Button>} /></Card>}
      {subjects && error && <p role="alert" className="mb-5 text-danger">{error}</p>}
      {subjects?.length === 0 && <Card><EmptyState title="Start with a subject" note="Every quiz and mock exam you take counts here" action={<Button onClick={() => navigate('/dashboard?new=1')}>Add a subject</Button>} /></Card>}
      {subjects && subject && (
        <>
          {subjects.length > 1 && (
            <TabBar label="Subjects" className="mb-5" value={subject.subject_id} onChange={id => setParams(view === 'weak' ? { subject: id, view: 'weak' } : { subject: id })} items={subjects.map(s => ({
              id: s.subject_id, label: <><span className="max-w-[14em] truncate">{s.name}</span><span className="tabular-nums">{pct(s.readiness)}</span></>,
            }))} />
          )}
          <Subject key={subject.subject_id} subject={subject} daysLeft={byId[subject.subject_id]?.daysLeft ?? null} mapping={mapping} onMap={() => map(subject.subject_id)} view={view} onViewChange={setView} />
        </>
      )}
    </AppShell>
  );
};
