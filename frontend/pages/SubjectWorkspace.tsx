import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronsUpDown, Trash2 } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AdaptiveExam } from '../components/AdaptiveExam';
import { AppShell } from '../components/AppShell';
import { AskNotes, AskScope } from '../components/AskNotes';
import { BoardsHub } from '../components/canvas/BoardsHub';
import { DiagramExplainer } from '../components/DiagramExplainer';
import { confirmAction, notify } from '../components/Feedback';
import { MindMap } from '../components/MindMap';
import { PastPapers } from '../components/PastPapers';
import { RemindersPanel } from '../components/RemindersPanel';
import { SectionDock } from '../components/SectionDock';
import { QuizResults } from '../components/study/QuizResults';
import { ResultHead } from '../components/study/ResultHead';
import { TopicVideos } from '../components/TopicVideos';
import { Button, Card, cn, EmptyState, IconButton, Input, SectionHead, Spinner, TabBar } from '../components/UIComponents';
import { useAllSubjects } from '../hooks/useAllSubjects';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { useWeakTopics } from '../hooks/useWeakTopics';
import { apiFetch } from '../services/apiClient';
import { Citation, documentText } from '../services/documentService';
import { savedAt } from '../services/studyService';
import { daysUntil, logStudyDay, studyDaysThisWeek } from '../services/studyStore';
import { TabType } from '../types';
import { Composer } from './subject/Composer';
import { ExamRoom } from './subject/ExamRoom';
import { Flashcards } from './subject/Flashcards';
import { Overview } from './subject/Overview';
import { Practice } from './subject/Practice';
import { Predictions } from './subject/Predictions';
import { SUBJECT_SECTIONS, SubjectTab } from './subject/sections';
import { SourceSelection, SourcesPane } from './subject/SourcesPane';
import { StudioPane, StudioTool } from './subject/StudioPane';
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
import { ExamResult, useMockExam } from './subject/useTimedExam';
import { WeakTopics } from './subject/WeakTopics';

const STUDIO_TOOLS: StudioTool[] = ['summary', 'flashcards', 'quiz', 'mindmap', 'diagrams', 'videos'];
const TOOL_LABEL: Record<StudioTool, string> = {
  summary: 'Summary',
  flashcards: 'Flashcards',
  quiz: 'Practice Quiz',
  mindmap: 'Mind Map',
  diagrams: 'Diagram Explainer',
  videos: 'Topic Videos',
};

const examIn = (examDate?: string) => {
  const days = daysUntil(examDate);
  if (days === null) return null;
  return days < 0 ? 'Exam done' : days === 0 ? 'Exam today' : `${days} day${days === 1 ? '' : 's'} left`;
};

/** Clean source reader shown in the right column of Notes when a file or citation is clicked. */
const SourceReader: React.FC<{ source: SourceSelection; onBack: () => void }> = ({ source, onBack }) => {
  const [text, setText] = useState<string | null>(source.localFile?.content ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (source.localFile?.content) {
      setText(source.localFile.content);
      setLoading(false);
      return;
    }
    if (!source.doc || source.doc.status !== 'completed') {
      setText(null);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    documentText(source.doc.id)
      .then(content => { if (live) setText(content); })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : "Couldn't load this source."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [source]);

  return (
    <Card className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={onBack} className="-ml-2">
            Back to Ask
          </Button>
          <span className="min-w-0 truncate font-medium text-ink" title={source.name}>{source.name}</span>
        </div>
        {source.doc?.page_count && (
          <span className="shrink-0 rounded-full bg-field px-2.5 py-0.5 text-[13px] text-muted">
            {source.doc.page_count} page{source.doc.page_count === 1 ? '' : 's'}
          </span>
        )}
      </div>
      <div className="max-h-[60vh] overflow-y-auto pr-1">
        {source.doc?.status === 'failed' && source.localFile?.content && (
          <p className="mb-4 rounded-item bg-field px-3.5 py-2.5 text-[14px] text-danger">
            {source.doc.failure_reason || "Couldn't index this file on the server."} Showing your local copy.
          </p>
        )}
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-muted"><Spinner />Loading source text…</div>
        ) : error ? (
          <p className="break-words py-4 text-danger">{error}</p>
        ) : source.doc && source.doc.status !== 'completed' && !source.localFile?.content ? (
          <p className="break-words py-4 text-muted">
            {source.doc.status === 'failed'
              ? source.doc.failure_reason || "Couldn't read this file."
              : 'This source is still being read. Its text will appear here once ready.'}
          </p>
        ) : text ? (
          <article className="max-w-[46em] whitespace-pre-wrap text-[16px] leading-[1.65] text-ink [overflow-wrap:anywhere]">
            {text}
          </article>
        ) : (
          <p className="py-4 text-muted">No readable text found in this source.</p>
        )}
      </div>
    </Card>
  );
};

/** Standalone Topic Videos finder inside Studio (gated by /api/videos/status). */
const VideosView: React.FC<{ initialTopic: string }> = ({ initialTopic }) => {
  const [topic, setTopic] = useState(initialTopic);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    apiFetch<{ enabled: boolean }>('/videos/status').then(r => setEnabled(r.enabled)).catch(() => setEnabled(false));
  }, []);
  if (enabled === null) return <Card><p className="py-6 text-muted">Checking video availability…</p></Card>;
  if (!enabled) return <Card><EmptyState title="Topic videos aren't enabled" note="YouTube video search isn't configured on this server yet." /></Card>;
  return (
    <Card>
      <h2>Topic Videos</h2>
      <p className="mt-1 text-muted">Short YouTube explainers for any concept in this subject</p>
      <div className="mt-4 max-w-md">
        <label htmlFor="studio-video-topic" className="sr-only">Topic</label>
        <Input
          id="studio-video-topic"
          value={topic}
          onChange={e => setTopic(e.target.value)}
          placeholder="Search a topic, e.g. Deadlocks"
        />
      </div>
      {topic.trim().length >= 2 && <TopicVideos key={topic.trim()} topic={topic.trim()} className="mt-5" />}
    </Card>
  );
};

/** Local timed mock exam result card with direct links into Studio tools. */
const LocalMockResult: React.FC<{
  result: ExamResult;
  onAgain: () => void;
  onWeak: () => void;
  onStudio: (tool: StudioTool, topic?: string) => void;
}> = ({ result: { questions, answers, score }, onAgain, onWeak, onStudio }) => {
  const missed = questions.filter(q => answers[q.id] !== q.correctIndex);
  return (
    <Card>
      <ResultHead
        score={score}
        total={questions.length}
        next={missed.length ? 'What you missed is in your weak topics' : 'All right. Keep practicing under exam timing'}
        actions={
          <>
            {missed.length > 0 && <Button onClick={onWeak}>Weak topics</Button>}
            <Button variant={missed.length ? 'secondary' : 'primary'} onClick={onAgain}>New mock exam</Button>
          </>
        }
      />
      {missed.length > 0 && (
        <ol className="mt-8">
          {missed.map(q => (
            <li key={q.id} className="border-t border-line py-5 first:border-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-72">
                  <h3 className="max-w-[36em] [overflow-wrap:anywhere]">{q.question}</h3>
                  <p className="mt-1.5">Answer: <span className="font-medium">{q.options[q.correctIndex]}</span></p>
                  <p className="text-muted">{answers[q.id] === undefined ? 'You skipped this one' : `You chose: ${q.options[answers[q.id]]}`}</p>
                  {q.explanation && <p className="mt-1.5 max-w-[40em] text-muted">{q.explanation}</p>}
                </div>
                {q.topic && (
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => onStudio('flashcards', q.topic)}>Flashcards</Button>
                    <Button size="sm" variant="secondary" onClick={() => onStudio('summary', q.topic)}>Summary</Button>
                    <Button size="sm" variant="ghost" onClick={() => onStudio('quiz', q.topic)}>Practice quiz</Button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
};

/** Full-width Mock Exams view inside Subject Exams (Timed mock vs Adaptive mock + history). */
const MockExamsSection: React.FC<{
  onAccount: boolean;
  material: ReturnType<typeof useMaterial>;
  weak: ReturnType<typeof useWeakTopics>;
  mock: ReturnType<typeof useMockExam>;
  onWeak: () => void;
  onStudio: (tool: StudioTool, topic?: string) => void;
}> = ({ onAccount, material, weak, mock, onWeak, onStudio }) => {
  const [mode, setMode] = useState<'timed' | 'adaptive'>('timed');
  const [adaptiveRunning, setAdaptiveRunning] = useState(false);

  if (adaptiveRunning) {
    return (
      <AdaptiveExam
        material={material.source}
        weakTopics={weak.topics.map(w => w.name)}
        onMissed={(topic, explanation) => {
          if (onAccount) weak.refresh();
          else weak.add(topic, 'exam', explanation);
        }}
        onFinished={logStudyDay}
        onExit={() => setAdaptiveRunning(false)}
      />
    );
  }

  if (mock.savedQuiz && mock.savedResult) {
    return (
      <QuizResults
        quiz={mock.savedQuiz}
        result={mock.savedResult}
        onAgain={mock.retryCurrent}
        onExit={mock.clearResult}
      />
    );
  }

  if (mock.localResult) {
    return (
      <LocalMockResult
        result={mock.localResult}
        onAgain={mock.clearResult}
        onWeak={onWeak}
        onStudio={onStudio}
      />
    );
  }

  const removeHistory = async (quizId: string, title: string) => {
    const ok = await confirmAction({
      title: `Delete "${title}"?`,
      message: 'Its score history will be removed. Weak topics stay.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) void mock.deleteSaved(quizId);
  };

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
      <Composer
        material={material}
        title="Mock exam"
        note="Separate from Studio quizzes — counts toward your exam readiness and weak topics"
        action={mode === 'adaptive' ? 'Start adaptive mock' : `Start ${mock.minutes}-minute mock`}
        onMake={mode === 'adaptive' ? () => setAdaptiveRunning(true) : () => { void mock.generateAndStart(); }}
        busy={mock.busy}
        working="Preparing your mock exam"
      >
        <div role="radiogroup" aria-label="Mock exam mode" className="grid gap-1.5 rounded-[36px] bg-tube p-1.5 text-white sm:grid-cols-2">
          {[
            { id: 'timed' as const, title: 'Timed mock', note: 'Against the clock, marked at the end' },
            { id: 'adaptive' as const, title: 'Adaptive mock', note: '10 questions adjusting to your level' },
          ].map(opt => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={mode === opt.id}
              onClick={() => setMode(opt.id)}
              className={cn(
                'rounded-[28px] px-5 py-2.5 text-left transition-colors focus-visible:outline-offset-[-3px] focus-visible:outline-white',
                mode === opt.id ? 'bg-here text-on' : 'hover:bg-white/5',
              )}
            >
              <span className="block font-medium">{opt.title}</span>
              <span className={cn('block text-[14px]', mode === opt.id ? 'text-on/80' : 'text-soft')}>{opt.note}</span>
            </button>
          ))}
        </div>

        {mode === 'timed' && (
          <div className="mt-5 flex flex-wrap gap-6">
            <div>
              <p className="mb-2 text-[15px] font-medium">Questions</p>
              <div role="radiogroup" aria-label="Question count" className="flex gap-2">
                {([5, 10, 15] as const).map(n => {
                  const active = mock.questionCount === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => mock.setQuestionCount(n)}
                      className={cn(
                        'h-11 min-w-[52px] rounded-full px-4 font-medium tabular-nums transition-colors',
                        active ? 'bg-here text-on' : 'bg-field text-ink hover:bg-line',
                      )}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-2 text-[15px] font-medium">Minutes</p>
              <div role="radiogroup" aria-label="Exam duration in minutes" className="flex gap-2">
                {[5, 10, 20, 30].map(m => {
                  const active = mock.minutes === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => mock.setMinutes(m)}
                      className={cn(
                        'h-11 min-w-[52px] rounded-full px-4 font-medium tabular-nums transition-colors',
                        active ? 'bg-here text-on' : 'bg-field text-ink hover:bg-line',
                      )}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Composer>

      <Card>
        <SectionHead title="Mock exam history" note="Your earlier timed attempts" className="mb-2" />
        {onAccount ? (
          mock.historyState === 'loading' ? (
            <p className="py-4 text-muted">Loading…</p>
          ) : mock.accountHistory.length === 0 ? (
            <p className="py-4 text-muted">Finished mock exams appear here.</p>
          ) : (
            <ul>
              {mock.accountHistory.map(item => (
                <li key={item.id} className="flex items-start gap-2 border-t border-line py-3.5 first:border-0">
                  <div className="min-w-0 flex-1">
                    <h3 className="line-clamp-2 text-[16px] [overflow-wrap:anywhere]">{item.title}</h3>
                    <p className="mt-0.5 text-[14px] text-muted">
                      {item.attempts === 0 ? 'Not finished' : `Best ${item.best_score}/${item.question_count}`} · {savedAt(item.created_at)}
                    </p>
                    <Button size="sm" variant="secondary" className="mt-2" onClick={() => { void mock.retakeSaved(item.id); }}>
                      Retake
                    </Button>
                  </div>
                  <IconButton size="sm" icon={Trash2} label={`Delete ${item.title}`} onClick={() => { void removeHistory(item.id, item.title); }} />
                </li>
              ))}
            </ul>
          )
        ) : mock.localHistory.length === 0 ? (
          <p className="py-4 text-muted">Finished mock exams appear here.</p>
        ) : (
          <ul>
            {mock.localHistory.map(item => (
              <li key={item.id} className="flex items-start gap-2 border-t border-line py-3.5 first:border-0">
                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-2 text-[16px] [overflow-wrap:anywhere]">{item.title}</h3>
                  <p className="mt-0.5 text-[14px] text-muted">{item.score}/{item.total} · {item.minutes} min · {item.date}</p>
                </div>
                <IconButton
                  size="sm"
                  icon={Trash2}
                  label={`Delete ${item.title}`}
                  onClick={() => { mock.deleteLocalHistory(item.id); }}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

/** Mobile-only subject switcher sitting OUTSIDE `<h1>` so desktop heading accessible text stays pure. */
const MobileSubjectSwitcher: React.FC<{ id: string }> = ({ id }) => {
  const navigate = useNavigate();
  const { subjects } = useAllSubjects();
  if (subjects.length <= 1) return null;
  return (
    <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-field text-muted lg:hidden">
      <ChevronsUpDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <select
        aria-label="Switch subject"
        value={id}
        onChange={e => navigate(`/subject/${e.target.value}`)}
        className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0"
      >
        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </span>
  );
};

const resolveTab = (rawTab: string | null, rawPane: string | null, rawTool: string | null): { tab: SubjectTab; studioTool: StudioTool | null } => {
  // Handle incoming ?pane=studio&tool=... deep links (from Exams, LikelyTopic, Progress).
  if (rawTool && STUDIO_TOOLS.includes(rawTool as StudioTool)) {
    return { tab: 'studio', studioTool: rawTool as StudioTool };
  }
  if (rawPane === 'sources') return { tab: 'upload', studioTool: null };
  if (rawPane === 'studio') return { tab: 'studio', studioTool: null };

  // Handle standard & legacy ?tab= values in place inside the subject.
  if (rawTab && STUDIO_TOOLS.includes(rawTab as StudioTool)) {
    return { tab: 'studio', studioTool: rawTab as StudioTool };
  }
  const valid: SubjectTab[] = ['overview', 'upload', 'studio', 'exam', 'papers', 'guess-engine', 'weak-topics', 'kanban', 'reminders', 'moodboard'];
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
  const [askScope, setAskScope] = useState<AskScope>('subject');
  const [refreshTick, setRefreshTick] = useState(0);
  const [targetDeckId, setTargetDeckId] = useState<string | null>(null);
  const [targetDiagramId, setTargetDiagramId] = useState<string | null>(null);

  const progress = useSubjectProgress().byId[id];

  // Shared subject state — persists while switching between the 5 sections.
  const weak = useWeakTopics(id, onAccount);
  const material = useMaterial(id, name, onAccount, Boolean(progress?.mastery?.has_notes));
  const summaries = useSummaries(id, onAccount, material);
  const cards = useCards(id, onAccount, material);
  const quiz = useQuiz(id, onAccount, material, weak);
  const mock = useMockExam(id, name, onAccount, material, weak);
  const predictions = usePredictions(id, name, material, weak.topics.map(w => w.name));
  const plan = usePlan(id, onAccount);
  const numbers = useNumbers(id, onAccount, tab === 'overview', cards.cards, quiz.earlier);

  // Links from Nova, Dashboard, Progress, or Exams can pass ?focus=<topic>.
  const focus = params.get('focus');
  const { setTopic } = material;
  useEffect(() => {
    if (focus) {
      setTopic(focus);
      if (studioTool === 'quiz') setAbout(focus);
    }
  }, [focus, studioTool, setTopic]);

  // Auto-select completed sources ONCE on initial load so Ask & Studio are ready immediately.
  const didInitSelection = useRef<string | null>(null);
  useEffect(() => {
    if (didInitSelection.current === id) return;
    const readyNames = material.choices.map(c => c.name);
    if (!readyNames.length) return;
    didInitSelection.current = id;
    if (material.picked.length === 0) {
      material.choose({ picked: readyNames, topic: focus ?? material.topic });
    }
  }, [id, material, focus]);

  const completedDocs = useMemo(
    () => material.documents.filter(d => d.status === 'completed'),
    [material.documents],
  );
  const selectedDocumentIds = useMemo(
    () => (onAccount ? completedDocs.filter(d => material.picked.includes(d.filename)).map(d => d.id) : undefined),
    [onAccount, completedDocs, material.picked],
  );
  const totalSources = material.choices.length;
  const selectedCount = material.choices.filter(c => material.picked.includes(c.name)).length;

  const openTab = useCallback((next: SubjectTab) => {
    setAbout(null);
    setPreviewSource(null);
    setTargetDeckId(null);
    setTargetDiagramId(null);
    setRefreshTick(t => t + 1);
    setParams({ tab: next }, { replace: true });
  }, [setParams]);

  const openStudioTool = useCallback((tool: StudioTool, topic?: string) => {
    if (topic) {
      material.choose({ picked: material.picked, topic });
      if (tool === 'quiz') setAbout(topic);
    } else {
      setAbout(null);
    }
    setRefreshTick(t => t + 1);
    const next = new URLSearchParams({ tab: tool });
    if (topic) next.set('focus', topic);
    setParams(next, { replace: true });
  }, [material, setParams]);

  const openLegacyTab = (next: TabType) => {
    if (next === 'summary' || next === 'mindmap' || next === 'diagrams' || next === 'flashcards' || next === 'quiz') {
      openStudioTool(next);
    } else {
      openTab(next);
    }
  };

  const studyTopic = (tool: StudioTool, topic: string) => {
    material.choose({ picked: [], topic });
    quiz.setAdaptive(false);
    openStudioTool(tool, topic);
  };

  const readSummary = (topic: string) => {
    openStudioTool('summary', topic);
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
      setPreviewSource({ name: doc.filename, doc });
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
  const metaParts = [
    left,
    subject.teacher,
    subject.credits ? `${subject.credits} credit${subject.credits === 1 ? '' : 's'}` : null,
  ].filter(Boolean);

  return (
    <AppShell
      title={name}
      note={
        <span className="mt-0.5 flex flex-wrap items-center gap-2">
          <MobileSubjectSwitcher id={id} />
          {metaParts.length > 0 && <span>{metaParts.join(' · ')}</span>}
        </span>
      }
      dock={
        <SectionDock
          label="Subject sections"
          value={section.id}
          onChange={next => openTab(SUBJECT_SECTIONS.find(s => s.id === next)!.tabs[0].id)}
          items={SUBJECT_SECTIONS.map(s => ({ id: s.id, label: s.label, icon: s.icon }))}
        />
      }
      context={
        <p className="px-3 pt-1 text-[15px] text-soft">
          Studied {studyDaysThisWeek()} of {Number(localStorage.getItem('goal_days') || 5)} days this week
        </p>
      }
    >
      {/* Secondary sub-tab bar for multi-tab sections (Exams & Plan) */}
      {section.tabs.length > 1 && (
        <TabBar<SubjectTab>
          className="mb-5"
          label={section.label}
          value={tab}
          onChange={openTab}
          items={section.tabs.map(t => ({
            ...t,
            count: t.id === 'weak-topics' ? weak.topics.length : undefined,
          }))}
        />
      )}

      {/* 1. OVERVIEW (original spacious screen restored) */}
      {tab === 'overview' && (
        <Overview
          subject={subject}
          workspace={workspace}
          numbers={numbers}
          weak={weak.topics.length}
          notes={material.choices.length}
          onOpen={openLegacyTab}
          onSummary={readSummary}
          onPractise={topic => studyTopic('quiz', topic)}
        />
      )}

      {/* 2. NOTES (pure course uploads/sources + cited Ask ONLY) */}
      {tab === 'upload' && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
          <SourcesPane
            material={material}
            activePreviewName={previewSource?.name ?? null}
            allSubjectsMode={askScope === 'all'}
            onPreview={setPreviewSource}
            onSelectAll={() => material.choose({ picked: material.choices.map(c => c.name), topic: material.topic })}
            onClearAll={() => material.choose({ picked: [], topic: material.topic })}
          />
          {previewSource ? (
            <SourceReader source={previewSource} onBack={() => setPreviewSource(null)} />
          ) : (
            <AskNotes
              subjectId={id}
              enabled={onAccount}
              searchable={completedDocs.length > 0}
              selectedDocumentIds={selectedDocumentIds}
              selectedCount={selectedCount}
              totalSources={totalSources}
              onScopeChange={setAskScope}
              onCitationClick={handleCitationClick}
            />
          )}
        </div>
      )}

      {/* 3. STUDIO (spacious unified AI learning lab + Library) */}
      {section.id === 'studio' && !studioTool && (
        <StudioPane
          subjectId={id}
          onAccount={onAccount}
          material={material}
          summaries={summaries}
          cards={cards}
          quiz={quiz}
          onOpenTool={tool => openStudioTool(tool)}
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
          onOpenDiagram={diagramId => {
            setTargetDiagramId(diagramId);
            openStudioTool('diagrams');
          }}
          onOpenNotes={() => openTab('upload')}
          refreshTick={refreshTick}
        />
      )}

      {section.id === 'studio' && studioTool && (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              icon={ArrowLeft}
              className="bg-panel"
              onClick={() => openTab('studio')}
            >
              Back to Studio
            </Button>
            <span className="font-medium text-muted">{TOOL_LABEL[studioTool]}</span>
          </div>

          {studioTool === 'summary' && (
            <Summaries
              subjectId={id}
              onAccount={onAccount}
              material={material}
              summaries={summaries}
              onPractise={from => {
                material.choose(from);
                openStudioTool('quiz', material.titleFor('quiz', from));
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
                subjectName={name}
                onPractise={topic => studyTopic('quiz', topic)}
                onSummary={readSummary}
                onUpload={() => openTab('upload')}
              />
            ) : (
              <Card>
                <EmptyState
                  title="Mind maps need your account"
                  note="Sign in and add this subject to your account to get an interactive topic map."
                />
              </Card>
            )
          )}

          {studioTool === 'diagrams' && <DiagramExplainer subjectId={id} subjectName={name} initialOpenId={targetDiagramId} />}
          {studioTool === 'videos' && <VideosView initialTopic={material.topic} />}
        </div>
      )}

      {/* 4. EXAMS (Mock exams, Past papers, Likely topics, Weak topics) */}
      {tab === 'exam' && (
        <MockExamsSection
          onAccount={onAccount}
          material={material}
          weak={weak}
          mock={mock}
          onWeak={() => openTab('weak-topics')}
          onStudio={(tool, topic) => openStudioTool(tool, topic)}
        />
      )}

      {tab === 'papers' && <PastPapers subjectId={id} enabled={onAccount} />}

      {tab === 'guess-engine' && (
        <Predictions
          notesOnly
          subjectId={id}
          onAccount={onAccount}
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

      {/* 5. PLAN (Tasks, Reminders, Board — always available!) */}
      {tab === 'kanban' && <Tasks plan={plan} onAccount={onAccount} />}
      {tab === 'reminders' && <RemindersPanel subjectKey={id} subjectName={name} />}
      {tab === 'moodboard' && (
        <BoardsHub
          scope={{ subjectId: id, remote: onAccount }}
          sharedNote={onAccount ? 'Shared with your study groups' : 'Kept in this browser'}
          ownsSubject={subject.owned !== false}
          className="min-h-[600px] lg:min-h-[calc(100dvh-15rem)]"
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

  if (workspace.subject) return <Workspace key={id} subject={workspace.subject} workspace={workspace} />;
  const back = <Button variant="secondary" onClick={() => navigate('/dashboard')}>Back to dashboard</Button>;
  return (
    <AppShell title="Subject">
      {workspace.status === 'loading' ? (
        <div role="status" aria-label="Loading subject" className="grid gap-5">
          <div className="h-28 animate-pulse rounded-panel bg-panel" />
          <div className="h-64 animate-pulse rounded-panel bg-panel" />
        </div>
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
