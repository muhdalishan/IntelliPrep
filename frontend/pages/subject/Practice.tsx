import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SavedQuizList, SavedQuizRunner } from '../../components/AccountQuiz';
import { AnswerOptions } from '../../components/study/AnswerOptions';
import { ResultHead } from '../../components/study/ResultHead';
import { StepTube } from '../../components/study/StepTube';
import { Button, Card, Working } from '../../components/UIComponents';
import { useQuietOwl } from '../../hooks/useQuietOwl';
import { Composer } from './Composer';
import { Earlier, WithEarlier } from './Earlier';
import { Material } from './useMaterial';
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
          <Button variant="secondary" onClick={() => quiz.start(questions)}>Try again</Button>
        </>}
      />
    </Card>
  );
  const question = questions[current];
  const chosen = answers[current];
  const marked = chosen !== undefined;
  return (
    <Card>
      <div className="mb-5 flex items-center justify-between gap-4">
        <p className="font-medium">Question {current + 1} of {questions.length}</p>
        <Button variant="secondary" size="sm" onClick={quiz.close}>Exit</Button>
      </div>
      <StepTube
        label="Questions"
        steps={questions.map((q, i) => ({
          state: i === current ? 'now' : i < answers.length ? (answers[i] === q.correctIndex ? 'done' : 'missed') : 'ahead',
          label: `Question ${i + 1}${i < answers.length ? (answers[i] === q.correctIndex ? ', right' : ', wrong') : ''}`,
          content: i + 1,
        }))}
      />
      <h2 className="max-w-[24em] py-6 text-[24px] leading-[1.15] tracking-[-.02em] [overflow-wrap:anywhere] lg:py-8 lg:text-[32px]">{question.question}</h2>
      <div className="[container-type:inline-size]">
        <AnswerOptions key={question.id} select options={question.options} chosen={chosen ?? null} correct={marked ? question.correctIndex : undefined} onChoose={quiz.answer} />
      </div>
      {marked && (
        <div className="animate-in mt-6">
          <p role="status" className="max-w-[36em] text-[16px]">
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
  stacked?: boolean;
  embedded?: boolean;
}> = ({ subjectId, onAccount, material, quiz, about, onChange, stacked = false, embedded = false }) => {
  const navigate = useNavigate();
  const examsLink = (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-field px-4 py-2.5 text-[14px]">
      <span className="text-muted">Looking for a timed or adaptive mock exam?</span>
      <button
        type="button"
        onClick={() => navigate(`/subject/${subjectId}/exams?tab=mock`)}
        className="inline-flex items-center gap-1 font-medium text-ink hover:opacity-80"
      >
        Exams<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );

  if (quiz.saved) return <SavedQuizRunner key={quiz.run} quiz={quiz.saved} onFinished={quiz.savedDone} onExit={quiz.closeSaved} />;
  if (quiz.active) return <LocalQuiz quiz={quiz} />;
  if (about && quiz.busy) return embedded
    ? <Working title="Writing your quiz" note="This can take up to a minute" className="py-6 [&_div]:h-20" />
    : <Card><Working title="Writing your quiz" note="This can take up to a minute" /></Card>;
  if (about) return (
    <div className="grid gap-4">
      <div className={embedded ? 'flex flex-wrap items-center justify-between gap-4' : 'rounded-panel bg-panel p-5 lg:px-8 lg:py-8 flex flex-wrap items-center justify-between gap-x-10 gap-y-6'}>
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-[26px] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[32px] lg:leading-[1.1]">{about}</h2>
          <p className="mt-1 text-muted">5 practice questions with explanations</p>
        </div>
        <div className="flex gap-2 max-sm:w-full">
          <Button variant="secondary" className="max-sm:flex-1" onClick={onChange}>Change</Button>
          <Button className="max-sm:flex-1" isLoading={material.loading} disabled={!material.ready} onClick={quiz.make}>Start quiz</Button>
        </div>
      </div>
      {examsLink}
    </div>
  );
  const composer = (
    <Composer
      embedded={embedded}
      material={material}
      title="Practice Quiz"
      note="5 quick questions with explanations from your checked sources or topic"
      action="Make quiz"
      onMake={quiz.make}
      busy={quiz.busy}
      working="Writing your quiz"
      aside={(onAccount || quiz.questions.length > 0) && <Button variant="secondary" className="max-sm:flex-1" onClick={quiz.openLatest}>Open latest</Button>}
    />
  );
  if (embedded) return <div className="grid gap-4">{composer}{examsLink}</div>;
  const beside = onAccount
    ? <SavedQuizList subjectId={subjectId} refreshKey={quiz.version} onOpen={quiz.openSaved} />
    : quiz.earlier.length > 0 && <Earlier title="Earlier quizzes" items={quiz.earlier.map(q => ({
      id: q.id, title: q.title ?? (q.doc.join(', ') || 'Quiz'), note: `${q.score}/${q.total}, ${q.date}`, action: 'Retake', onOpen: q.questions?.length ? () => quiz.start(q.questions!) : undefined,
    }))} />;
  return (
    <WithEarlier earlier={beside} stacked={stacked}>
      {composer}
      {examsLink}
    </WithEarlier>
  );
};
