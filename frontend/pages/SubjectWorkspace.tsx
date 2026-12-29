import React, { useEffect, useState } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { SectionDock } from '../components/SectionDock';
import { BoardsHub } from '../components/canvas/BoardsHub';
import { DiagramExplainer } from '../components/DiagramExplainer';
import { notify } from '../components/Feedback';
import { MindMap } from '../components/MindMap';
import { RemindersPanel } from '../components/RemindersPanel';
import { Button, Card, EmptyState, TabBar } from '../components/UIComponents';
import { useAllSubjects } from '../hooks/useAllSubjects';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { useWeakTopics } from '../hooks/useWeakTopics';
import { useShowBoards } from '../services/boardsPreference';
import { daysUntil, studyDaysThisWeek } from '../services/studyStore';
import { TabType } from '../types';
import { Exam } from './subject/Exam';
import { ExamRoom } from './subject/ExamRoom';
import { Flashcards } from './subject/Flashcards';
import { Notes } from './subject/Notes';
import { Overview } from './subject/Overview';
import { Practice } from './subject/Practice';
import { Predictions } from './subject/Predictions';
import { sectionsFor } from './subject/sections';
import { Summaries } from './subject/Summaries';
import { Tasks } from './subject/Tasks';
import { useCards } from './subject/useCards';
import { useMaterial } from './subject/useMaterial';
import { useNumbers } from './subject/useNumbers';
import { usePlan } from './subject/usePlan';
import { usePredictions } from './subject/usePredictions';
import { useQuiz } from './subject/useQuiz';
import { useSubject, WorkspaceSubject } from './subject/useSubject';
import { useSummaries } from './subject/useSummaries';
import { useTimedExam } from './subject/useTimedExam';
import { WeakTopics } from './subject/WeakTopics';

const examIn = (examDate?: string) => {
  const days = daysUntil(examDate);
  if (days === null) return null;
  return days < 0 ? 'Exam done' : days === 0 ? 'Exam today' : `${days} day${days === 1 ? '' : 's'} left`;
};

/** The subject's name. On phones, where there is no sidebar, pressing it switches subject and keeps the section. */
const SubjectTitle: React.FC<{ id: string; name: string; left: string | null; tab: TabType }> = ({ id, name, left, tab }) => {
  const navigate = useNavigate();
  const { subjects } = useAllSubjects();
  return (
    <span className="relative inline-block rounded-item focus-within:outline focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-here">
      {name}{left && <> <span className="whitespace-nowrap text-muted">{left}</span></>}
      {subjects.length > 1 && <>
        <ChevronsUpDown className="ml-1.5 inline h-5 w-5 text-muted lg:hidden" strokeWidth={1.75} aria-hidden="true" />
        <select aria-label="Switch subject" value={id} onChange={e => navigate(`/subject/${e.target.value}?tab=${tab}`)} className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0 lg:hidden">
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </>}
    </span>
  );
};

const Workspace: React.FC<{ subject: WorkspaceSubject; workspace: ReturnType<typeof useSubject> }> = ({ subject, workspace }) => {
  const { id, name } = subject;
  const { onAccount } = workspace;
  const [params, setParams] = useSearchParams();
  const showBoards = useShowBoards();

  const wanted = params.get('tab') as TabType | null;
  const sections = sectionsFor(showBoards || wanted === 'moodboard');
  const section = sections.find(s => s.tabs.some(t => t.id === wanted)) ?? sections[0];
  const tab = section.tabs.find(t => t.id === wanted)?.id ?? 'overview';
  // What the student pressed Practise on: the quiz page then only asks them to start.
  const [about, setAbout] = useState<string | null>(null);
  const open = (next: TabType) => { setAbout(null); setParams({ tab: next }, { replace: true }); };

  const progress = useSubjectProgress().byId[id];

  // What is being made or answered lives here, so it is still there after a look at another section.
  const weak = useWeakTopics(id, onAccount);
  const material = useMaterial(id, name, onAccount, Boolean(progress?.mastery?.has_notes));
  const summaries = useSummaries(id, onAccount, material);
  const cards = useCards(id, onAccount, material);
  const quiz = useQuiz(id, onAccount, material, weak);
  const exam = useTimedExam(quiz.questions, onAccount, weak);
  const predictions = usePredictions(id, name, material, weak.topics.map(w => w.name));
  const plan = usePlan(id, onAccount);
  const numbers = useNumbers(id, onAccount, tab === 'overview', cards.cards, quiz.earlier);

  // Links from Nova, the dashboard and My progress can name a topic.
  const focus = params.get('focus');
  const { setTopic } = material;
  useEffect(() => { if (focus) { setTopic(focus); if (tab === 'quiz') setAbout(focus); } }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const study = (next: TabType, topic: string) => { material.choose({ picked: [], topic }); quiz.setAdaptive(false); open(next); if (next === 'quiz') setAbout(topic); };
  const readSummary = (topic: string) => { open('summary'); summaries.openTopic(topic); };
  const flagWeak = async (card: { front: string; back: string }) => {
    if (weak.topics.some(w => w.name.includes(card.front))) { notify('Already in your weak topics', 'info'); return; }
    await weak.add(card.front, 'flashcard', `The answer is “${card.back}”`);
    notify('Added to your weak topics', 'success');
  };

  if (tab === 'exam' && exam.running) {
    return <ExamRoom subject={name} questions={quiz.questions} exam={exam} onLeave={() => { exam.leave(); open('overview'); }} />;
  }

  const left = examIn(subject.examDate);
  const count = (tabId: string) => (tabId === 'practice' || tabId === 'weak-topics' ? weak.topics.length : undefined);
  return (
    <AppShell
      title={<SubjectTitle id={id} name={name} left={left} tab={tab} />}
      note={[subject.teacher, subject.credits && `${subject.credits} credit${subject.credits === 1 ? '' : 's'}`].filter(Boolean).join(', ')}
      // The owner asked for the sections in a floating dock, not in the sidebar.
      dock={<SectionDock label="Subject sections" value={section.id} onChange={next => open(sections.find(s => s.id === next)!.tabs[0].id)}
        items={sections.map(s => ({ id: s.id, label: s.label, icon: s.icon }))} />}
      context={<p className="px-3 pt-1 text-[15px] text-soft">Studied {studyDaysThisWeek()} of {Number(localStorage.getItem('goal_days') || 5)} days this week</p>}
    >
      {section.tabs.length > 1 && (
        <TabBar className="mb-5" label={section.label} value={section.tabs.find(t => t.id === tab)?.within ?? tab} onChange={open} items={section.tabs.filter(t => !t.within).map(t => ({ ...t, count: count(t.id) }))} />
      )}

      {tab === 'overview' && <Overview subject={subject} workspace={workspace} numbers={numbers} weak={weak.topics.length} notes={material.choices.length} onOpen={open} onSummary={readSummary} onPractise={topic => study('quiz', topic)} />}
      {tab === 'upload' && <Notes subjectId={id} onAccount={onAccount} material={material} onSummarise={file => { summaries.make({ picked: [file], topic: '' }); open('summary'); }} onAdded={file => { if (onAccount && !progress?.topics.length) { open('overview'); return; } summaries.close(); material.choose({ picked: [file], topic: '' }); open('summary'); }} />}
      {tab === 'mindmap' && (onAccount
        ? <MindMap subjectId={id} subjectName={name} onPractise={topic => study('quiz', topic)} onSummary={readSummary} onUpload={() => open('upload')} />
        : <Card><EmptyState title="Mind maps need your account" note="Sign in and add this subject to your account to get one" /></Card>)}
      {tab === 'summary' && <Summaries subjectId={id} onAccount={onAccount} material={material} summaries={summaries} onPractise={from => { material.choose(from); quiz.setAdaptive(false); open('quiz'); setAbout(material.titleFor('quiz', from)); }} />}
      {tab === 'diagrams' && <DiagramExplainer subjectId={id} subjectName={name} />}
      {tab === 'flashcards' && <Flashcards subjectId={id} onAccount={onAccount} material={material} cards={cards} onFlagWeak={flagWeak} />}
      {tab === 'quiz' && <Practice subjectId={id} onAccount={onAccount} material={material} quiz={quiz} weak={weak} about={about} onChange={() => setAbout(null)} onTimed={() => open('exam')} />}
      {tab === 'exam' && <Exam material={material} quiz={quiz} exam={exam} onWeak={() => open('weak-topics')} onKind={kind => { if (kind !== 'exam') { quiz.setAdaptive(kind === 'adaptive'); open('quiz'); } }} />}
      {tab === 'weak-topics' && <WeakTopics subjectId={id} onAccount={onAccount} weak={weak} onPractise={topic => (topic ? study('quiz', topic) : open('quiz'))} />}
      {tab === 'guess-engine' && <Predictions subjectId={id} onAccount={onAccount} material={material} predictions={predictions} onPractise={topic => study('quiz', topic)} />}
      {tab === 'kanban' && <Tasks plan={plan} onAccount={onAccount} />}
      {tab === 'reminders' && <RemindersPanel subjectKey={id} subjectName={name} />}
      {tab === 'moodboard' && (
        <BoardsHub scope={{ subjectId: id, remote: onAccount }} sharedNote={onAccount ? 'Shared with your study groups' : 'Kept in this browser'} ownsSubject={subject.owned !== false} className="min-h-[600px] lg:min-h-[calc(100dvh-15rem)]" />
      )}
    </AppShell>
  );
};

export const SubjectWorkspace: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const workspace = useSubject(id);

  // Groups moved out of subjects; old links to that tab still work.
  const toGroups = params.get('tab') === 'studyroom';
  useEffect(() => { if (toGroups) navigate('/groups', { replace: true }); }, [toGroups, navigate]);
  if (toGroups) return null;

  if (workspace.subject) return <Workspace subject={workspace.subject} workspace={workspace} />;
  const back = <Button variant="secondary" onClick={() => navigate('/dashboard')}>Back to dashboard</Button>;
  return (
    <AppShell title="Subject">
      {workspace.status === 'loading' ? <div role="status" aria-label="Loading subject" className="h-[116px] rounded-[60px] bg-tube" />
        : workspace.status === 'failed' ? <Card><EmptyState pose="oops" title="Couldn't open this subject" note="Check your connection and try again" action={<><Button onClick={workspace.retry}>Try again</Button>{back}</>} /></Card>
          : <Card><EmptyState pose="oops" title="This subject isn't here" note="It may have been deleted, or is no longer shared with you" action={back} /></Card>}
    </AppShell>
  );
};
