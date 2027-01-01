import React, { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { AdaptiveExam } from '../../components/AdaptiveExam';
import { confirmAction, notify } from '../../components/Feedback';
import { MakeCard } from '../../components/study/MakeCard';
import { QuizResults } from '../../components/study/QuizResults';
import { ResultHead } from '../../components/study/ResultHead';
import { SavedPanel, SavedRow } from '../../components/study/SavedPanel';
import { ScopeTube } from '../../components/study/ScopeTube';
import { Button, Card, EmptyState, Working } from '../../components/UIComponents';
import { savedAt } from '../../services/studyService';
import { logStudyDay } from '../../services/studyStore';
import type { StudioTool } from './StudioPane';
import { Choice, Material } from './useMaterial';
import { useNotesMaker } from './useNotesMaker';
import { Weak } from './useQuiz';
import { ExamResult, useMockExam } from './useTimedExam';

type MockExam = ReturnType<typeof useMockExam>;
type OpenStudio = (tool: StudioTool, topic?: string) => void;
type Mode = 'timed' | 'adaptive';

const MODES: { id: Mode; label: string }[] = [{ id: 'timed', label: 'Timed' }, { id: 'adaptive', label: 'Adaptive' }];
const COUNTS = ([5, 10, 15] as const).map(n => ({ id: String(n), label: String(n), value: n }));
const MINUTES = [5, 10, 20, 30].map(n => ({ id: String(n), label: String(n) }));

/** One labelled choice in the pop-up. */
const Setting: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div><p className="mb-1.5 font-medium">{label}</p>{children}</div>
);

/** A mock exam taken in this browser, with what was missed. */
const LocalResult: React.FC<{ result: ExamResult; onAgain: () => void; onWeak: () => void; onStudio: OpenStudio }> = ({ result: { questions, answers, score }, onAgain, onWeak, onStudio }) => {
  const missed = questions.filter(q => answers[q.id] !== q.correctIndex);
  return (
    <Card>
      <ResultHead score={score} total={questions.length} next={missed.length ? 'What you missed is in your weak topics' : 'All right. Keep practising against the clock'} actions={<>
        {missed.length > 0 && <Button onClick={onWeak}>Weak topics</Button>}
        <Button variant={missed.length ? 'ghost' : 'primary'} onClick={onAgain}>Done</Button>
      </>} />
      {missed.length > 0 && (
        <ol className="mt-8">
          {missed.map(q => (
            <li key={q.id} className="border-t border-line py-5 first:border-0">
              <h3 className="max-w-[36em] [overflow-wrap:anywhere]">{q.question}</h3>
              <p className="mt-1.5">Answer: <span className="font-medium">{q.options[q.correctIndex]}</span></p>
              <p className="text-muted">{answers[q.id] === undefined ? 'You skipped this one' : `You chose: ${q.options[answers[q.id]]}`}</p>
              {q.explanation && <p className="mt-1.5 max-w-[40em] text-muted">{q.explanation}</p>}
              {q.topic && (
                <div className="-ml-3.5 mt-1 flex flex-wrap">
                  <Button size="sm" variant="ghost" onClick={() => onStudio('quiz', q.topic)}>Practise</Button>
                  <Button size="sm" variant="ghost" onClick={() => onStudio('summary', q.topic)}>Summary</Button>
                  <Button size="sm" variant="ghost" onClick={() => onStudio('flashcards', q.topic)}>Flashcards</Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
};

/** Every exam made for this subject, newest first. */
const YourExams: React.FC<{ mock: MockExam; onAccount: boolean }> = ({ mock, onAccount }) => {
  const remove = async (title: string, act: () => void) => {
    if (await confirmAction({ title: `Delete "${title}"?`, message: 'The exam and its scores will be deleted. Weak topics stay.', confirmLabel: 'Delete exam', danger: true })) act();
  };
  const saved = (onAccount ? mock.accountHistory : []).map(exam => {
    const title = exam.title.replace(/^mock exam:\s*/i, '');
    const score = exam.attempts ? `Best ${exam.best_score}/${exam.question_count}` : `Not finished yet, ${exam.question_count} questions`;
    return { at: exam.created_at, row: (
      <SavedRow key={exam.id} title={title} action={exam.attempts ? 'Retake' : 'Start'} opening={mock.opening === exam.id}
        note={`${score}, ${mock.minutesFor(exam)} min, ${savedAt(exam.created_at)}`}
        onOpen={() => { void mock.openSaved(exam); }} onDelete={() => { void remove(title, () => { void mock.deleteSaved(exam.id); }); }} />
    ) };
  });
  const local = mock.localHistory.map(exam => ({ at: exam.at ?? '', row: (
    <SavedRow key={exam.id} title={exam.title} action="Retake"
      note={`${exam.score}/${exam.total}, ${exam.adaptive ? 'adaptive' : `${exam.minutes} min`}, ${exam.date}`}
      onOpen={exam.questions?.length ? () => mock.openLocal(exam) : undefined} onDelete={() => { void remove(exam.title, () => mock.deleteLocalHistory(exam.id)); }} />
  ) }));
  const newest = [...saved, ...local].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  return <SavedPanel title="Your exams" state={mock.historyState} onRetry={mock.refreshHistory}>{newest.map(exam => exam.row)}</SavedPanel>;
};

/** The exams made so far, and the pop-up that makes another. */
export const MockExams: React.FC<{
  onAccount: boolean;
  material: Material;
  weak: Weak;
  mock: MockExam;
  onWeak: () => void;
  onStudio: OpenStudio;
}> = ({ onAccount, material, weak, mock, onWeak, onStudio }) => {
  const [mode, setMode] = useState<Mode>('timed');
  const [adaptive, setAdaptive] = useState<{ title: string; material: Material['source'] } | null>(null);
  const timed = mode === 'timed';

  const startAdaptive = async (from: Choice, name: string) => {
    try {
      setAdaptive({ title: name.trim() || mock.aboutWhat(from), material: { ...material.sourceOf(from), text: await material.textFor(from.picked) } });
      return true;
    } catch (error) {
      notify(`Couldn't read your notes. ${error instanceof Error ? error.message : ''}`, 'error');
      return false;
    }
  };

  const maker = useNotesMaker(material, {
    title: 'Create an exam',
    note: timed ? 'Against the clock, marked at the end' : '10 questions that get harder or easier as you answer',
    action: () => 'Create and start',
    onMake: (from, name) => (timed ? mock.create(from, name) : startAdaptive(from, name)),
    settings: (
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <Setting label="Format"><ScopeTube label="Format" options={MODES} value={mode} onChange={(id: Mode) => setMode(id)} /></Setting>
        {timed && <>
          <Setting label="Questions"><ScopeTube label="Questions" options={COUNTS} value={String(mock.questionCount)} onChange={id => mock.setQuestionCount(COUNTS.find(c => c.id === id)!.value)} /></Setting>
          <Setting label="Minutes"><ScopeTube label="Minutes" options={MINUTES} value={String(mock.minutes)} onChange={id => mock.setMinutes(Number(id))} /></Setting>
        </>}
      </div>
    ),
  });

  if (adaptive) return (
    <AdaptiveExam
      material={adaptive.material}
      weakTopics={weak.topics.map(w => w.name)}
      onMissed={(topic, explanation) => {
        if (onAccount) weak.refresh();
        else weak.add(topic, 'exam', explanation);
      }}
      onFinished={({ score, total }) => { logStudyDay(); mock.keepAdaptive(adaptive.title, score, total); }}
      onExit={() => setAdaptive(null)}
    />
  );
  if (mock.submitting) return <Card><Working title="Scoring your exam" /></Card>;
  if (mock.busy) return <Card><Working title="Writing your exam" note="This can take up to a minute. The clock starts when it's ready" /></Card>;
  if (mock.unsent) return (
    <Card>
      <EmptyState pose="oops" title="Your answers weren't sent" note="They are still here. Check your connection, then send them again"
        action={<><Button onClick={() => { void mock.finish(); }}>Send again</Button><Button variant="ghost" onClick={mock.discard}>Discard</Button></>} />
    </Card>
  );
  if (mock.savedQuiz && mock.savedResult) return <QuizResults quiz={mock.savedQuiz} result={mock.savedResult} onAgain={mock.retryCurrent} onExit={mock.clearResult} />;
  if (mock.localResult) return <LocalResult result={mock.localResult} onAgain={mock.clearResult} onWeak={onWeak} onStudio={onStudio} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <MakeCard icon={ClipboardCheck} title="Exams" note="A practice exam from your notes, timed or adaptive" action="Create an exam" onMake={() => maker.open()} />
      <YourExams mock={mock} onAccount={onAccount} />
      {maker.dialog}
    </div>
  );
};
