import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RowsSkeleton, TilesSkeleton, TopicsSkeleton } from '../components/Skeleton';
import { ArrowLeft, ChevronsUpDown } from 'lucide-react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { AskNotes } from '../components/AskNotes';
import { notify } from '../components/Feedback';
import { MindMap } from '../components/MindMap';
import { PastPapers } from '../components/PastPapers';
import { RowMenu } from '../components/RowMenu';
import { SectionDock } from '../components/SectionDock';
import { SourceReader } from '../components/study/SourceReader';
import { TopicVideos } from '../components/TopicVideos';
import { Button, Card, EmptyState, Field, Input } from '../components/UIComponents';
import { useAllSubjects } from '../hooks/useAllSubjects';
import { useFreshTopics } from '../hooks/useFreshTopics';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { useWeakTopics } from '../hooks/useWeakTopics';
import { apiFetch } from '../services/apiClient';
import { Citation } from '../services/documentService';
import { daysUntil } from '../services/studyStore';
import { TabType } from '../types';
import { ExamRoom } from './subject/ExamRoom';
import { Flashcards } from './subject/Flashcards';
import { MockExams } from './subject/MockExams';
import { Overview } from './subject/Overview';
import { Practice } from './subject/Practice';
import { Predictions } from './subject/Predictions';
import { SUBJECT_SECTIONS, SubjectTab } from './subject/sections';
import { SourceSelection, SourcesPane } from './subject/SourcesPane';
import { StudioPane, StudioTool } from './subject/StudioPane';
import { Summaries } from './subject/Summaries';
import { useCards } from './subject/useCards';
import { useMaterial } from './subject/useMaterial';
import { useNumbers } from './subject/useNumbers';
import { usePredictions } from './subject/usePredictions';
import { useQuiz } from './subject/useQuiz';
import { useSubject, WorkspaceSubject } from './subject/useSubject';
import { useSummaries } from './subject/useSummaries';
import { useMockExam } from './subject/useTimedExam';
import { WeakTopics } from './subject/WeakTopics';

const STUDIO_TOOLS: StudioTool[] = ['summary', 'flashcards', 'quiz', 'mindmap', 'videos'];
const examIn = (examDate?: string) => {
  const days = daysUntil(examDate);
  if (days === null) return null;
  return days < 0 ? 'Exam done' : days === 0 ? 'Exam today' : `${days} day${days === 1 ? '' : 's'} left`;
};

/** Standalone Topic Videos finder inside Studio (gated by /api/videos/status). */
const VideosView: React.FC<{ initialTopic: string }> = ({ initialTopic }) => {
  const [topic, setTopic] = useState(initialTopic);
  const [searched, setSearched] = useState('');
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    apiFetch<{ enabled: boolean }>('/videos/status').then(r => setEnabled(r.enabled)).catch(() => setEnabled(false));
  }, []);
  if (enabled === null) return <Card><RowsSkeleton label="Loading videos" /></Card>;
  if (!enabled) return <Card><EmptyState title="Topic videos aren't available yet" /></Card>;
  return (
    <Card>
      <h2 className="mb-4">Topic videos</h2>
      <form onSubmit={e => { e.preventDefault(); setSearched(topic.trim()); }} className="flex flex-wrap items-end gap-3">
        <Field label="Topic" className="min-w-0 flex-1 basis-60">
          <Input value={topic} onChange={e => setTopic(e.target.value)} placeholder="For example, deadlocks" />
        </Field>
        <Button type="submit" disabled={topic.trim().length < 2} className="max-sm:w-full">Find videos</Button>
      </form>
      {searched && <TopicVideos key={searched} topic={searched} alwaysOpen className="mt-2" />}
    </Card>
  );
};

/** Mobile-only subject switcher sitting OUTSIDE `<h1>` so desktop heading accessible text stays pure. */
const MobileSubjectSwitcher: React.FC<{ id: string; tab: string }> = ({ id, tab }) => {
  const navigate = useNavigate();
  const { subjects } = useAllSubjects();
  if (subjects.length <= 1) return null;
  return (
    <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wash text-muted lg:hidden">
      <ChevronsUpDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <select
        aria-label="Switch subject"
        value={id}
        onChange={e => navigate(`/subject/${e.target.value}?tab=${tab}`)}
        className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0"
      >
        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </span>
  );
};

/** Where a subject's plan went: the planner, showing that subject. Ollie and older links still ask for these. */
const IN_PLANNER: Record<string, string> = { plan: 'tasks', kanban: 'tasks', reminders: 'reminders', moodboard: 'board' };

const resolveTab = (rawTab: string | null, rawPane: string | null, rawTool: string | null): { tab: SubjectTab; studioTool: StudioTool | null } => {
  // Handle incoming ?pane=studio&tool=... deep links (from Exams, LikelyTopic, Progress).
  if (rawTool && STUDIO_TOOLS.includes(rawTool as StudioTool)) {
    return { tab: 'studio', studioTool: rawTool as StudioTool };
  }
  if (rawPane === 'sources') return { tab: 'upload', studioTool: null };
  if (rawPane === 'studio') return { tab: 'studio', studioTool: null };

  // Ollie calls the section "exams".
  if (rawTab === 'exams') return { tab: 'exam', studioTool: null };
  // Pictures are added as notes now.
  if (rawTab === 'diagrams') return { tab: 'studio', studioTool: null };

  // Handle standard & legacy ?tab= values in place inside the subject.
  if (rawTab && STUDIO_TOOLS.includes(rawTab as StudioTool)) {
    return { tab: 'studio', studioTool: rawTab as StudioTool };
  }
  const valid: SubjectTab[] = ['overview', 'upload', 'studio', 'exam', 'papers', 'guess-engine', 'weak-topics'];
  if (rawTab && valid.includes(rawTab as SubjectTab)) {
    return { tab: rawTab as SubjectTab, studioTool: null };
  }
  return { tab: 'overview', studioTool: null };
};

const Workspace: React.FC<{ subject: WorkspaceSubject; workspace: ReturnType<typeof useSubject> }> = ({ subject, workspace }) => {
  const { id, name } = subject;
  const { onAccount } = workspace;
  const [params, setParams] = useSearchParams();

  const { tab, studioTool } = resolveTab(params.get('tab'), params.get('pane'), params.get('tool'));
  const section = SUBJECT_SECTIONS.find(s => s.tabs.some(t => t.id === tab)) ?? SUBJECT_SECTIONS[0];

  const [about, setAbout] = useState<string | null>(null);
  const [previewSource, setPreviewSource] = useState<SourceSelection | null>(null);
  const [choosingNotes, setChoosingNotes] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [targetDeckId, setTargetDeckId] = useState<string | null>(null);

  const progress = useSubjectProgress().byId[id];

  // Shared subject state — kept while switching between sections.
  const weak = useWeakTopics(id, onAccount);
  const material = useMaterial(id, name, onAccount, Boolean(progress?.mastery?.has_notes));
  const topics = useFreshTopics(onAccount ? id : null, material.documents.some(d => d.status === 'processing' || d.status === 'uploaded'));
  const summaries = useSummaries(id, onAccount, material);
  const cards = useCards(id, onAccount, material);
  const quiz = useQuiz(id, onAccount, material, weak);
  const mock = useMockExam(id, name, onAccount, material, weak);
  const predictions = usePredictions(id, name, material, weak.topics.map(w => w.name));
  const numbers = useNumbers(id, onAccount, tab === 'overview', cards.cards, quiz.earlier);

  // Links from Ollie, Dashboard, Progress, or Exams can pass ?focus=<topic>.
  const focus = params.get('focus');
  useEffect(() => {
    if (focus) prepareTopic(focus);
  }, [focus, studioTool]); // eslint-disable-line react-hooks/exhaustive-deps -- once per link

  // Auto-select completed sources ONCE on initial load so Ask & Studio are ready immediately.
  const didInitSelection = useRef<string | null>(null);
  useEffect(() => {
    if (didInitSelection.current === id) return;
    // Ticking a note fetches its text, so not before a section that uses it is opened; and not
    // before the account's notes are listed, or ones from another device would be left out.
    if (tab === 'overview' || !material.listed || !material.choices.length) return;
    didInitSelection.current = id;
    // A topic is taught from the pages about it, which the server finds when no note is ticked.
    if (!material.picked.length && !material.topic && !focus) material.choose({ picked: material.choices.map(c => c.name), topic: '' });
  }, [id, tab, material, focus]);

  const completedDocs = useMemo(
    () => material.documents.filter(d => d.status === 'completed'),
    [material.documents],
  );
  const selectedDocumentIds = useMemo(
    () => (onAccount ? completedDocs.filter(d => material.picked.includes(d.filename)).map(d => d.id) : undefined),
    [onAccount, completedDocs, material.picked],
  );

  const openTab = useCallback((next: SubjectTab) => {
    setAbout(null);
    setPreviewSource(null);
    setChoosingNotes(false);
    setTargetDeckId(null);
    setRefreshTick(t => t + 1);
    setParams({ tab: next }, { replace: true });
  }, [setParams]);

  const openStudioTool = useCallback((tool: StudioTool) => {
    setAbout(null);
    setRefreshTick(t => t + 1);
    setParams({ tab: tool }, { replace: true });
  }, [setParams]);

  /** Sets up a tool for one topic, closing what was open in it from before. */
  const prepareTopic = (topic: string) => {
    material.choose({ picked: [], topic });
    summaries.close();
    quiz.closeSaved();
    quiz.close();
    setAbout(topic);
  };

  const openNote = (note: SourceSelection) => { openTab('upload'); setPreviewSource(note); };

  const openLegacyTab = (next: TabType) => {
    if (next === 'summary' || next === 'mindmap' || next === 'flashcards' || next === 'quiz') {
      openStudioTool(next);
    } else {
      openTab(next);
    }
  };

  const studyTopic = (tool: StudioTool, topic: string) => {
    openStudioTool(tool);
    prepareTopic(topic);
  };

  const readSummary = (topic: string) => {
    openStudioTool('summary');
    summaries.openTopic(topic);
  };

  const flagWeak = async (card: { front: string; back: string }) => {
    if (weak.topics.some(w => w.name.includes(card.front))) {
      notify('Already in your weak topics', 'info');
      return;
    }
    await weak.add(card.front, 'flashcard', `The answer is “${card.back}”`);
    notify('Added to your weak topics', 'success');
  };

  const handleCitationClick = useCallback((citation: Citation) => {
    const doc = material.documents.find(d => d.id === citation.document_id);
    if (doc) {
      setPreviewSource({ name: doc.filename, doc, localFile: material.files.find(f => f.name === doc.filename), page: citation.page_start });
      return;
    }
    const localFile = material.files.find(f => f.name === citation.filename);
    setPreviewSource({ name: citation.filename, localFile });
  }, [material.documents, material.files]);

  if (tab === 'exam' && mock.running) {
    return (
      <ExamRoom
        subject={name}
        questions={mock.roomQuestions}
        exam={mock}
        onLeave={() => { mock.leave(); }}
      />
    );
  }

  const left = examIn(subject.examDate);
  const busyTool = (studioTool === 'summary' && summaries.reading) || (studioTool === 'quiz' && (quiz.saved || quiz.active));
  return (
    <AppShell
      title={name}
      // The sidebar already says how long is left; phones don't show it.
      note={
        <span className="flex items-center gap-2 lg:hidden">
          <MobileSubjectSwitcher id={id} tab={studioTool ?? tab} />
          {left}
        </span>
      }
      // On phones it sits at the end of the line under the title, not on a line of its own.
      actions={section.id !== 'studio' && section.tabs.length > 1 && (
        <RowMenu label={`More in ${section.label}`} text="More" className="-mr-3 ml-auto max-lg:-mt-11" items={section.tabs.map(t => ({
          label: t.label, checked: t.id === tab, note: t.id === 'weak-topics' && weak.topics.length ? weak.topics.length : undefined, onSelect: () => openTab(t.id),
        }))} />
      )}
      dock={
        <SectionDock
          label="Subject sections"
          value={section.id}
          onChange={next => openTab(SUBJECT_SECTIONS.find(s => s.id === next)!.tabs[0].id)}
          items={SUBJECT_SECTIONS}
        />
      }
    >
      {tab === 'overview' && (
        <Overview
          subject={subject}
          workspace={workspace}
          numbers={numbers}
          weak={weak.topics.length}
          material={material}
          topics={topics}
          onOpenNote={openNote}
          onOpen={openLegacyTab}
          onSummary={readSummary}
          onPractise={topic => studyTopic('quiz', topic)}
        />
      )}

      {tab === 'upload' && <>
        <Button variant="ghost" size="sm" icon={ArrowLeft} className="-ml-3.5 mb-2" onClick={() => openTab('studio')}>Studio</Button>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
          <SourcesPane material={material} activePreviewName={previewSource?.name ?? null} onPreview={setPreviewSource} choosing={choosingNotes} onDoneChoosing={() => setChoosingNotes(false)} />
          <div className="min-w-0">
            {previewSource && <SourceReader key={`${previewSource.doc?.id ?? previewSource.name}:${previewSource.page ?? 1}`} name={previewSource.name} page={previewSource.page} local={previewSource.localFile?.content}
              // A note opened while it was being read shows as ready once it is.
              doc={material.documents.find(d => d.id === previewSource.doc?.id) ?? previewSource.doc} onBack={() => setPreviewSource(null)} />}
            {/* Kept while a note is read, so the conversation is still there on the way back. */}
            <AskNotes
              className={previewSource ? 'hidden' : undefined}
              subjectId={id}
              enabled={onAccount}
              searchable={completedDocs.length > 0}
              selectedDocumentIds={selectedDocumentIds}
              totalSources={completedDocs.length}
              onScopeChange={scope => { if (scope === 'all') setChoosingNotes(false); }}
              onAllNotes={() => { setChoosingNotes(false); material.choose({ picked: material.choices.map(c => c.name), topic: material.topic }); }}
              onChooseNotes={() => setChoosingNotes(true)}
              onCitationClick={handleCitationClick}
            />
          </div>
        </div>
      </>}

      {tab === 'studio' && !studioTool && (
        <StudioPane
          subjectId={id}
          onAccount={onAccount}
          material={material}
          summaries={summaries}
          cards={cards}
          quiz={quiz}
          onAskNotes={() => openTab('upload')}
          onOpenNote={openNote}
          onOpenTool={tool => { if (tool === 'summary') summaries.close(); openStudioTool(tool); }}
          onOpenSummary={s => {
            summaries.open({ title: s.title, content: s.content, notes: material.namesOf(s.source_document_ids) });
            openStudioTool('summary');
          }}
          onOpenQuiz={saved => {
            quiz.openSaved(saved);
            openStudioTool('quiz');
          }}
          onOpenDeck={deckId => {
            setTargetDeckId(deckId);
            openStudioTool('flashcards');
          }}
          refreshTick={refreshTick}
        />
      )}

      {section.id === 'studio' && studioTool && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {/* A summary being read and a running quiz have their own way out. */}
          {!busyTool && <Button variant="ghost" size="sm" icon={ArrowLeft} className="-ml-3.5 justify-self-start" onClick={() => openTab('studio')}>Studio</Button>}

          {studioTool === 'summary' && (
            <Summaries
              subjectId={id}
              onAccount={onAccount}
              material={material}
              summaries={summaries}
              onPractise={from => {
                openStudioTool('quiz');
                material.choose(from);
                quiz.closeSaved();
                quiz.close();
                setAbout(material.titleFor('quiz', from));
              }}
            />
          )}

          {studioTool === 'flashcards' && (
            <Flashcards
              subjectId={id}
              onAccount={onAccount}
              material={material}
              cards={cards}
              onFlagWeak={flagWeak}
              initialDeckId={targetDeckId}
              onDeckOpened={() => setTargetDeckId(null)}
              topic={about}
            />
          )}

          {studioTool === 'quiz' && (
            <Practice
              subjectId={id}
              onAccount={onAccount}
              material={material}
              quiz={quiz}
              about={about}
              onChange={() => setAbout(null)}
            />
          )}

          {studioTool === 'mindmap' && (
            onAccount ? (
              <MindMap
                subjectId={id}
                onPractise={topic => studyTopic('quiz', topic)}
                onSummary={readSummary}
                onUpload={() => openTab('upload')}
              />
            ) : (
              <Card>
                <EmptyState
                  title="Mind maps need your account"
                  note="Sign in and add this subject to your account"
                />
              </Card>
            )
          )}

          {studioTool === 'videos' && <VideosView initialTopic={material.topic} />}
        </div>
      )}

      {tab === 'exam' && (
        <MockExams
          onAccount={onAccount}
          material={material}
          weak={weak}
          mock={mock}
          onWeak={() => openTab('weak-topics')}
          onStudio={(tool, topic) => (topic ? studyTopic(tool, topic) : openStudioTool(tool))}
        />
      )}

      {tab === 'papers' && <PastPapers subjectId={id} enabled={onAccount} />}

      {tab === 'guess-engine' && (
        <Predictions
          subjectId={id}
          material={material}
          predictions={predictions}
          onPractise={topic => studyTopic('quiz', topic)}
        />
      )}

      {tab === 'weak-topics' && (
        <WeakTopics
          subjectId={id}
          onAccount={onAccount}
          weak={weak}
          onPractise={topic => (topic ? studyTopic('quiz', topic) : openStudioTool('quiz'))}
        />
      )}

    </AppShell>
  );
};

export const SubjectWorkspace: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const workspace = useSubject(id);

  // Groups moved out of subjects; old links to that tab still redirect cleanly.
  const toGroups = params.get('tab') === 'studyroom';
  useEffect(() => { if (toGroups) navigate('/groups', { replace: true }); }, [toGroups, navigate]);
  if (toGroups) return null;
  const plannerTab = IN_PLANNER[params.get('tab') ?? ''];
  if (plannerTab) return <Navigate to={`/planner?tab=${plannerTab}&subject=${id}`} replace />;

  if (workspace.subject) return <Workspace key={id} subject={workspace.subject} workspace={workspace} />;
  const back = <Button variant="secondary" onClick={() => navigate('/dashboard')}>Back to dashboard</Button>;
  return (
    <AppShell title="Subject">
      {workspace.status === 'loading' ? (
        <div className="grid gap-4"><TopicsSkeleton /><TilesSkeleton label="Loading subject" /></div>
      ) : workspace.status === 'failed' ? (
        <Card>
          <EmptyState
            pose="oops"
            title="Couldn't open this subject"
            note="Check your connection and try again"
            action={<><Button onClick={workspace.retry}>Try again</Button>{back}</>}
          />
        </Card>
      ) : (
        <Card>
          <EmptyState
            pose="oops"
            title="This subject isn't here"
            note="It may have been deleted, or is no longer shared with you"
            action={back}
          />
        </Card>
      )}
    </AppShell>
  );
};
