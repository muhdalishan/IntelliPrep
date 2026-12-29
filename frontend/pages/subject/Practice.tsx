import React from 'react';
import { SavedQuizList, SavedQuizRunner } from '../../components/AccountQuiz';
import { AdaptiveExam } from '../../components/AdaptiveExam';
import { AnswerOptions } from '../../components/study/AnswerOptions';
import { ResultHead } from '../../components/study/ResultHead';
import { StepTube } from '../../components/study/StepTube';
import { Button, Card, Working } from '../../components/UIComponents';
import { useQuietOwl } from '../../hooks/useQuietOwl';
import { logStudyDay } from '../../services/studyStore';
import { Composer } from './Composer';
import { Earlier, WithEarlier } from './Earlier';
import { PracticeKind } from './PracticeKind';
import { Material } from './useMaterial';
import { Quiz, Weak } from './useQuiz';

/** A quiz marked question by question, for subjects kept in this browser. */
const LocalQuiz: React.FC<{ quiz: Quiz }> = ({ quiz }) => {
  const { questions, current, answers, score, finished } = quiz;
  useQuietOwl(!finished);
  if (finished) return (
    <Card>
      <ResultHead score={score} total={questions.length} next={score === questions.length ? 'All right. Move on to a new topic' : 'What you missed is in your weak topics'} actions={<>
        <Button onClick={quiz.close}>Done</Button>
        <Button variant="secondary" onClick={() => quiz.start(questions)}>Try again</Button>
      </>} />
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
      <StepTube label="Questions" steps={questions.map((q, i) => ({
        state: i === current ? 'now' : i < answers.length ? (answers[i] === q.correctIndex ? 'done' : 'missed') : 'ahead',
        label: `Question ${i + 1}${i < answers.length ? (answers[i] === q.correctIndex ? ', right' : ', wrong') : ''}`, content: i + 1,
      }))} />
      <h2 className="max-w-[24em] py-8 text-[26px] leading-[1.15] tracking-[-.02em] [overflow-wrap:anywhere] lg:py-12 lg:text-[38px]">{question.question}</h2>
      <div className="[container-type:inline-size]">
        <AnswerOptions key={question.id} select options={question.options} chosen={chosen ?? null} correct={marked ? question.correctIndex : undefined} onChoose={quiz.answer} />
      </div>
      {marked && (
        <div className="animate-in mt-6">
          <p role="status" className="max-w-[36em] text-[18px]">
            <strong>{chosen === question.correctIndex ? 'Correct' : 'Not quite'}</strong>
            {question.explanation && <span className="mt-1 block">{question.explanation}</span>}
          </p>
          <Button className="mt-5 max-sm:w-full" onClick={quiz.next}>{current === questions.length - 1 ? 'Finish quiz' : 'Next question'}</Button>
        </div>
      )}
    </Card>
  );
};

/** `about`: the student already chose what to practise, so only Start is left to press. */
export const Practice: React.FC<{
  subjectId: string; onAccount: boolean; material: Material; quiz: Quiz; weak: Weak;
  about: string | null; onChange: () => void; onTimed: () => void;
}> = ({ subjectId, onAccount, material, quiz, weak, about, onChange, onTimed }) => {
  if (quiz.adaptiveOn) return (
    <AdaptiveExam
      material={material.source}
      weakTopics={weak.topics.map(w => w.name)}
      // The server has already recorded an account subject's miss.
      onMissed={(topic, explanation) => { if (onAccount) weak.refresh(); else weak.add(topic, 'exam', explanation); }}
      onFinished={logStudyDay}
      onExit={() => quiz.setAdaptiveOn(false)}
    />
  );
  if (quiz.saved) return <SavedQuizRunner key={quiz.run} quiz={quiz.saved} onFinished={quiz.savedDone} onExit={quiz.closeSaved} />;
  if (quiz.active) return <LocalQuiz quiz={quiz} />;
  if (about && quiz.busy) return <Card><Working title="Writing your quiz" note="This can take up to a minute" /></Card>;
  if (about) return (
    <Card role="region" aria-label="Ready to practise" className="flex flex-wrap items-center justify-between gap-x-10 gap-y-6 lg:py-8">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="text-[30px] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[40px] lg:leading-[1.1]">{about}</h2>
        <p className="mt-1.5 text-muted">5 questions with explanations</p>
      </div>
      <div className="flex gap-2 max-sm:w-full">
        <Button variant="secondary" size="lg" className="max-sm:flex-1 max-sm:px-4" onClick={onChange}>Change</Button>
        <Button size="lg" className="max-sm:flex-1 max-sm:px-4" isLoading={material.loading} disabled={!material.ready} onClick={quiz.make}>Start quiz</Button>
      </div>
    </Card>
  );
  const beside = onAccount
    ? <SavedQuizList subjectId={subjectId} refreshKey={quiz.version} onOpen={quiz.openSaved} />
    : quiz.earlier.length > 0 && <Earlier title="Earlier quizzes" items={quiz.earlier.map(q => ({
      id: q.id, title: q.title ?? (q.doc.join(', ') || 'Quiz'), note: `${q.score}/${q.total}, ${q.date}`, action: 'Retake', onOpen: q.questions?.length ? () => quiz.start(q.questions!) : undefined,
    }))} />;
  return (
    <WithEarlier earlier={beside}>
      <Composer
        material={material}
        title="Practise"
        action={quiz.adaptive ? 'Start adaptive quiz' : 'Make quiz'}
        onMake={quiz.adaptive ? () => quiz.setAdaptiveOn(true) : quiz.make}
        busy={quiz.busy}
        working="Writing your quiz"
        aside={!quiz.adaptive && (onAccount || quiz.questions.length > 0) && <Button variant="secondary" className="max-sm:flex-1" onClick={quiz.openLatest}>Open latest</Button>}
      >
        <PracticeKind value={quiz.adaptive ? 'adaptive' : 'quiz'} onChange={kind => (kind === 'exam' ? onTimed() : quiz.setAdaptive(kind === 'adaptive'))} />
      </Composer>
    </WithEarlier>
  );
};
