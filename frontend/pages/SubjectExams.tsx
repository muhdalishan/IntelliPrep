import React, { useMemo, useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AdaptiveExam } from '../components/AdaptiveExam';
import { AppShell } from '../components/AppShell';
import { confirmAction } from '../components/Feedback';
import { PastPapers } from '../components/PastPapers';
import { QuizResults } from '../components/study/QuizResults';
import { ResultHead } from '../components/study/ResultHead';
import { Badge, Button, Card, cn, EmptyState, IconButton, Input, Row, SectionHead, TabBar } from '../components/UIComponents';
import { useSubjectProgress } from '../hooks/useSubjectProgress';
import { useWeakTopics } from '../hooks/useWeakTopics';
import { savedAt } from '../services/studyService';
import { daysUntil, logStudyDay } from '../services/studyStore';
import { ExamTab } from '../types';
import { Composer } from './subject/Composer';
import { ExamRoom } from './subject/ExamRoom';
import { Predictions } from './subject/Predictions';
import { useMaterial } from './subject/useMaterial';
import { usePredictions } from './subject/usePredictions';
import { useSubject, WorkspaceSubject } from './subject/useSubject';
import { ExamResult, useMockExam } from './subject/useTimedExam';

type MockMode = 'timed' | 'adaptive';

const asExamTab = (raw: string | null): ExamTab =>
  raw === 'papers' || raw === 'predictions' ? raw : 'mock';

const countdownCopy = (examDate?: string) => {
  const days = daysUntil(examDate);
  if (days === null) return null;
  if (days < 0) return { label: 'Exam done', tone: 'quiet' as const };
  if (days === 0) return { label: 'Exam today', tone: 'here' as const };
  if (days === 1) return { label: '1 day left', tone: 'here' as const };
  return { label: `${days} days left`, tone: days <= 14 ? ('here' as const) : ('quiet' as const) };
};

const LocalExamResultCard: React.FC<{
  subjectId: string;
  result: ExamResult;
  onAgain: () => void;
  onWeak: () => void;
}> = ({ subjectId, result: { questions, answers, score }, onAgain, onWeak }) => {
  const navigate = useNavigate();
  const missed = questions.filter(q => answers[q.id] !== q.correctIndex);
  const studio = (tool: 'flashcards' | 'summary' | 'quiz', topic?: string) =>
    navigate(`/subject/${subjectId}?pane=studio&tool=${tool}${topic ? `&focus=${encodeURIComponent(topic)}` : ''}`);

  return (
    <Card>
      <ResultHead
        score={score}
        total={questions.length}
        next={missed.length ? 'What you missed is now in your weak topics' : 'All right. Keep practicing under exam timing'}
        actions={
          <>
            {missed.length > 0 && <Button onClick={onWeak}>Review weak topics</Button>}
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
                    <Button size="sm" variant="secondary" onClick={() => studio('flashcards', q.topic)}>Flashcards</Button>
                    <Button size="sm" variant="secondary" onClick={() => studio('summary', q.topic)}>Summary</Button>
                    <Button size="sm" variant="ghost" onClick={() => studio('quiz', q.topic)}>Practice quiz</Button>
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

const SubjectExamsInner: React.FC<{ subject: WorkspaceSubject; workspace: ReturnType<typeof useSubject> }> = ({ subject, workspace }) => {
  const { id, name } = subject;
  const { onAccount } = workspace;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const activeTab = asExamTab(params.get('tab'));
  const [mockMode, setMockMode] = useState<MockMode>('timed');
  const [adaptiveRunning, setAdaptiveRunning] = useState(false);

  const progress = useSubjectProgress().byId[id];
  const weak = useWeakTopics(id, onAccount);
  const material = useMaterial(id, name, onAccount, Boolean(progress?.mastery?.has_notes));
  const mock = useMockExam(id, name, onAccount, material, weak);
  const predictions = usePredictions(id, name, material, weak.topics.map(w => w.name));

  const setTab = (next: ExamTab) => {
    setAdaptiveRunning(false);
    setParams({ tab: next }, { replace: true });
  };

  const studioUrl = (tool: 'flashcards' | 'summary' | 'quiz', topic?: string) =>
    `/subject/${id}?pane=studio&tool=${tool}${topic ? `&focus=${encodeURIComponent(topic)}` : ''}`;

  const topWeak = useMemo(() => weak.topics.slice(0, 4), [weak.topics]);
  const readiness = progress?.topics.length ? Math.round(progress.readiness) : null;
  const countdown = countdownCopy(subject.examDate);

  if (activeTab === 'mock' && mock.running) {
    return (
      <ExamRoom
        subject={name}
        questions={mock.roomQuestions}
        exam={mock}
        onLeave={() => {
          mock.leave();
        }}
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

  const startPrimaryExam = () => {
    setTab('mock');
    if (material.ready) {
      if (mockMode === 'adaptive') setAdaptiveRunning(true);
      else void mock.generateAndStart();
    } else {
      document.getElementById('mock-exam-composer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <AppShell
      title={`${name} Exams`}
      note={
        <span className="mt-0.5 flex flex-wrap items-center gap-2">
          <span>Mock exams, past papers, and likely exam topics.</span>
          {countdown && <Badge tone={countdown.tone}>{countdown.label}</Badge>}
          {readiness !== null && <Badge>{readiness}% ready</Badge>}
        </span>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate(`/subject/${id}`)}>Notes &amp; Studio</Button>
          <Button onClick={startPrimaryExam} isLoading={mock.busy}>Start mock exam</Button>
        </div>
      }
    >
      {/* Header strip: exam date editor + readiness snapshot */}
      <Card className="mb-5 flex flex-wrap items-center justify-between gap-5 py-5">
        <div className="flex flex-wrap items-center gap-4">
          {workspace.setExamDate ? (
            <label className="flex items-center gap-3 font-medium">
              <span className="text-muted">Exam date</span>
              <Input
                type="date"
                key={subject.examDate}
                defaultValue={subject.examDate?.slice(0, 10) ?? ''}
                className="w-[185px]"
                onBlur={e => {
                  const next = e.target.value;
                  if (next !== (subject.examDate?.slice(0, 10) ?? '')) void workspace.setExamDate?.(next);
                }}
              />
            </label>
          ) : (
            <p className="text-muted">
              Exam date: <span className="font-medium text-ink">{subject.examDate ? subject.examDate.slice(0, 10) : 'Not set'}</span>
            </p>
          )}
          {progress && progress.topics.length > 0 && (
            <p className="text-[16px] text-muted">
              {progress.topics.filter(t => t.state === 'done').length} of {progress.topics.length} topics learned
              {progress.mastery?.counts.weak ? ` · ${progress.mastery.counts.weak} weak` : ''}
            </p>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={() => navigate(`/progress?subject=${id}`)}>Open full Progress</Button>
      </Card>

      {/* Compact "Focus before exam" weak-topics strip */}
      {topWeak.length > 0 && (
        <Card className="mb-5 py-4 lg:py-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[20px]">Focus before exam</h2>
            <Button size="sm" variant="ghost" onClick={() => navigate(`/progress?subject=${id}&view=weak`)}>See all weak topics</Button>
          </div>
          <ul className="grid gap-2">
            {topWeak.map(topic => (
              <li key={topic.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-2.5 first:border-0 first:pt-0">
                <span className="min-w-0 flex-1 basis-52 font-medium [overflow-wrap:anywhere]">{topic.name}</span>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => navigate(studioUrl('flashcards', topic.name))}>Flashcards</Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate(studioUrl('summary', topic.name))}>Summary</Button>
                  <Button size="sm" variant="ghost" onClick={() => navigate(studioUrl('quiz', topic.name))}>Practice quiz</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <TabBar
        className="mb-5"
        label="Exams section"
        value={activeTab}
        onChange={setTab}
        items={[
          { id: 'mock', label: 'Mock Exams' },
          { id: 'papers', label: 'Past Papers' },
          { id: 'predictions', label: 'Likely Topics' },
        ]}
      />

      {activeTab === 'mock' && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div id="mock-exam-composer" className="min-w-0">
            {mockMode === 'adaptive' && adaptiveRunning ? (
              <AdaptiveExam
                material={material.source}
                weakTopics={weak.topics.map(w => w.name)}
                onMissed={(topic, explanation) => {
                  if (onAccount) weak.refresh();
                  else void weak.add(topic, 'exam', explanation);
                }}
                onFinished={logStudyDay}
                onExit={() => setAdaptiveRunning(false)}
              />
            ) : mock.savedQuiz && mock.savedResult ? (
              <QuizResults
                quiz={mock.savedQuiz}
                result={mock.savedResult}
                onAgain={mock.retryCurrent}
                onExit={mock.clearResult}
              />
            ) : mock.localResult ? (
              <LocalExamResultCard
                subjectId={id}
                result={mock.localResult}
                onAgain={mock.clearResult}
                onWeak={() => navigate(`/progress?subject=${id}&view=weak`)}
              />
            ) : (
              <Composer
                material={material}
                title={mockMode === 'timed' ? 'Timed mock exam' : 'Adaptive mock exam'}
                note={mockMode === 'timed'
                  ? 'Fresh exam questions under a countdown timer. Scored at the end and tracked in Mastery.'
                  : '10 questions that get harder after two right answers in a row and lean on your weak topics.'}
                action={mockMode === 'timed' ? `Start ${mock.minutes}-min mock exam` : 'Start adaptive mock exam'}
                onMake={() => {
                  if (mockMode === 'timed') void mock.generateAndStart();
                  else setAdaptiveRunning(true);
                }}
                busy={mock.busy || mock.submitting}
                working={mock.submitting ? 'Scoring your mock exam' : 'Writing your mock exam'}
              >
                <div className="grid gap-5">
                  <div role="radiogroup" aria-label="Mock exam mode" className="grid gap-1.5 rounded-[40px] bg-tube p-2 text-white sm:grid-cols-2">
                    {([
                      { id: 'timed', title: 'Timed mock', note: 'Against the clock, scored at the end' },
                      { id: 'adaptive', title: 'Adaptive mock', note: '10 questions that scale in difficulty' },
                    ] as const).map(option => {
                      const selected = mockMode === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setMockMode(option.id)}
                          className={cn(
                            'min-h-[64px] rounded-[32px] px-5 py-2.5 text-left transition-colors duration-200 focus-visible:outline-offset-[-3px] focus-visible:outline-white',
                            selected ? 'bg-here text-on' : 'hover:bg-white/5',
                          )}
                        >
                          <span className="block text-[18px] font-medium">{option.title}</span>
                          <span className={cn('block text-[15px] leading-[1.3]', !selected && 'text-soft')}>{option.note}</span>
                        </button>
                      );
                    })}
                  </div>

                  {mockMode === 'timed' && (
                    <div className="flex flex-wrap gap-6">
                      <div>
                        <p className="mb-2 font-medium">Questions</p>
                        <div role="radiogroup" aria-label="Number of questions" className="flex w-fit gap-2 rounded-full bg-tube p-1.5">
                          {([5, 10, 15] as const).map(count => (
                            <button
                              key={count}
                              type="button"
                              role="radio"
                              aria-checked={mock.questionCount === count}
                              onClick={() => mock.setQuestionCount(count)}
                              className={cn(
                                'grid h-11 min-w-12 place-items-center rounded-full px-3 text-[17px] font-medium transition-colors',
                                mock.questionCount === count ? 'bg-here text-on' : 'text-soft hover:text-white',
                              )}
                            >
                              {count}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="mb-2 font-medium">Minutes</p>
                        <div role="radiogroup" aria-label="Exam duration in minutes" className="flex w-fit gap-2 rounded-full bg-tube p-1.5">
                          {[5, 10, 20, 30].map(mins => (
                            <button
                              key={mins}
                              type="button"
                              role="radio"
                              aria-checked={mock.minutes === mins}
                              onClick={() => mock.setMinutes(mins)}
                              className={cn(
                                'grid h-11 min-w-12 place-items-center rounded-full px-3 text-[17px] font-medium transition-colors',
                                mock.minutes === mins ? 'bg-here text-on' : 'text-soft hover:text-white',
                              )}
                            >
                              {mins}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </Composer>
            )}
          </div>

          <Card>
            <SectionHead title="Mock exam history" note="Separate from Studio quizzes" />
            {onAccount ? (
              mock.historyState === 'loading' ? (
                <p role="status" className="py-4 text-muted">Loading attempts</p>
              ) : mock.historyState === 'failed' ? (
                <Button size="sm" variant="secondary" onClick={mock.refreshHistory}>Try again</Button>
              ) : !mock.accountHistory.length ? (
                <p className="py-2 text-muted">Completed timed mock exams appear here to retake and compare scores.</p>
              ) : (
                <div>
                  {mock.accountHistory.map(item => (
                    <Row
                      key={item.id}
                      title={<span className="line-clamp-2 [overflow-wrap:anywhere]">{item.title.replace(/^Mock exam:\s*/i, '')}</span>}
                      note={`${item.attempts === 0 ? 'Not taken yet' : `Best ${item.best_score}/${item.question_count}, last ${item.last_score}/${item.question_count}`}, ${savedAt(item.created_at)}`}
                    >
                      <Button size="sm" variant="secondary" isLoading={mock.busy} onClick={() => void mock.retakeSaved(item.id)}>
                        {item.attempts === 0 ? 'Start' : 'Retake'}
                      </Button>
                      <IconButton size="sm" icon={Trash2} label={`Delete ${item.title}`} onClick={() => void removeHistory(item.id, item.title)} />
                    </Row>
                  ))}
                </div>
              )
            ) : !mock.localHistory.length ? (
              <p className="py-2 text-muted">Completed timed mock exams appear here in this browser.</p>
            ) : (
              <div>
                {mock.localHistory.map(item => (
                  <Row key={item.id} title={item.title} note={`${item.score}/${item.total} · ${item.minutes} min · ${item.date}`} />
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'papers' && <PastPapers subjectId={id} enabled={onAccount} />}

      {activeTab === 'predictions' && (
        <div className="grid gap-5">
          <Card className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="text-muted">Estimate likely exam topics from your notes below, or analyze real past papers.</p>
            <Button size="sm" variant="secondary" onClick={() => setTab('papers')}>Upload past papers</Button>
          </Card>
          <Predictions
            subjectId={id}
            onAccount={onAccount}
            material={material}
            predictions={predictions}
            notesOnly
            onPractise={topic => navigate(studioUrl('quiz', topic))}
          />
        </div>
      )}
    </AppShell>
  );
};

export const SubjectExams: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const workspace = useSubject(id);

  if (workspace.subject) return <SubjectExamsInner subject={workspace.subject} workspace={workspace} />;

  const back = <Button variant="secondary" onClick={() => navigate('/exams')}>Back to Exams</Button>;
  return (
    <AppShell title="Exams">
      {workspace.status === 'loading' ? (
        <div role="status" aria-label="Loading exams" className="h-[116px] animate-pulse rounded-panel bg-panel" />
      ) : workspace.status === 'failed' ? (
        <Card><EmptyState pose="oops" title="Couldn't open this subject" note="Check your connection and try again" action={<><Button onClick={workspace.retry}>Try again</Button>{back}</>} /></Card>
      ) : (
        <Card><EmptyState pose="oops" title="This subject isn't here" note="It may have been deleted, or is no longer shared with you" action={back} /></Card>
      )}
    </AppShell>
  );
};
