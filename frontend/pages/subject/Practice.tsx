import React from 'react';
import { ListChecks } from 'lucide-react';
import { SavedQuizList, SavedQuizRunner } from '../../components/AccountQuiz';
import { MakeCard } from '../../components/study/MakeCard';
import { AnswerOptions } from '../../components/study/AnswerOptions';
import { ResultHead } from '../../components/study/ResultHead';
import { StepTube } from '../../components/study/StepTube';
import { Button, Card, Working } from '../../components/UIComponents';
import { useQuietOwl } from '../../hooks/useQuietOwl';
import { Earlier } from './Earlier';
import { Material } from './useMaterial';
import { useNotesMaker } from './useNotesMaker';
import { Quiz } from './useQuiz';

/** A 5-question quiz marked question by question, for subjects kept in this browser. */
const LocalQuiz: React.FC<{ quiz: Quiz }> = ({ quiz }) => {
  const { questions, current, answers, score, finished } = quiz;
  useQuietOwl(!finished);
  if (finished) return (
    <Card>
      <ResultHead
        score={score}
        total={questions.length}
        next={score === questions.length ? 'All right. Move on to a new topic' : 'What you missed is in your weak topics'}
        actions={<>
          <Button onClick={quiz.close}>Done</Button>
          <Button variant="ghost" onClick={() => quiz.start(questions)}>Try again</Button>
        </>}
      />
    </Card>
  );
  const question = questions[current];
  const chosen = answers[current];
  const marked = chosen !== undefined;
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-4">
        <p>Question {current + 1} of {questions.length}</p>
        <Button variant="ghost" size="sm" className="-mr-3.5" onClick={quiz.close}>Exit</Button>
      </div>
      <StepTube
        label="Questions"
        steps={questions.map((q, i) => ({
          state: i === current ? 'now' : i < answers.length ? (answers[i] === q.correctIndex ? 'done' : 'missed') : 'ahead',
          label: `Question ${i + 1}${i < answers.length ? (answers[i] === q.correctIndex ? ', right' : ', wrong') : ''}`,
          content: i + 1,
        }))}
      />
      <h2 className="max-w-[32em] pb-5 pt-7 text-[22px] leading-[1.3] [overflow-wrap:anywhere] lg:text-[24px]">{question.question}</h2>
      <AnswerOptions key={question.id} select options={question.options} chosen={chosen ?? null} correct={marked ? question.correctIndex : undefined} onChoose={quiz.answer} />
      {marked && (
        <div className="animate-in mt-6">
          <p role="status" className="max-w-[40em]">
            <strong>{chosen === question.correctIndex ? 'Correct' : 'Not quite'}</strong>
            {question.explanation && <span className="mt-1 block text-muted">{question.explanation}</span>}
          </p>
          <Button className="mt-5 max-sm:w-full" onClick={quiz.next}>{current === questions.length - 1 ? 'Finish quiz' : 'Next question'}</Button>
        </div>
      )}
    </Card>
  );
};

/**
 * Low-stakes 5-question Practice Quiz inside Studio.
 * Timed and adaptive mock exams live in the dedicated Exams section.
 */
export const Practice: React.FC<{
  subjectId: string;
  onAccount: boolean;
  material: Material;
  quiz: Quiz;
  about: string | null;
  onChange: () => void;
}> = ({ subjectId, onAccount, material, quiz, about, onChange }) => {
  const maker = useNotesMaker(material, {
    title: 'Make a quiz', note: '5 questions from everything you tick',
    action: ({ notes }) => (notes.length > 1 ? `Make a quiz from ${notes.length} notes` : 'Make quiz'),
    onMake: quiz.make,
  });
  if (quiz.saved) return <SavedQuizRunner key={quiz.run} quiz={quiz.saved} onFinished={quiz.savedDone} onExit={quiz.closeSaved} />;
  if (quiz.active) return <LocalQuiz quiz={quiz} />;
  if (quiz.busy) return <Card><Working title={!about && maker.count > 1 ? `Writing a quiz from ${maker.count} notes` : 'Writing your quiz'} note="This can take up to a minute" /></Card>;
  if (about) return (
    <Card className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="[overflow-wrap:anywhere]">{about}</h2>
        <p className="mt-0.5 text-muted">5 questions, each one explained</p>
      </div>
      <div className="flex gap-1 max-sm:w-full max-sm:flex-row-reverse">
        <Button variant="ghost" onClick={() => { onChange(); maker.open(about); }}>Change</Button>
        <Button className="max-sm:flex-1" isLoading={material.loading} disabled={!material.ready} onClick={() => { void quiz.make(); }}>Start quiz</Button>
      </div>
    </Card>
  );
  const made = onAccount
    ? <SavedQuizList subjectId={subjectId} refreshKey={quiz.version} onOpen={quiz.openSaved} />
    : quiz.earlier.length > 0 && <Earlier title="Your quizzes" items={quiz.earlier.map(q => ({
      id: q.id, title: q.title ?? (q.doc.join(', ') || 'Quiz'), note: `${q.score}/${q.total}, ${q.date}`, action: 'Retake', onOpen: q.questions?.length ? () => quiz.start(q.questions!) : undefined,
    }))} />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <MakeCard icon={ListChecks} title="Quizzes" note="5 questions from your notes, each one explained" action="Make a quiz" onMake={() => maker.open()} />
      {made}
      {maker.dialog}
    </div>
  );
};
