import React, { useState } from 'react';
import { ResultHead } from '../../components/study/ResultHead';
import { Button, Card, cn } from '../../components/UIComponents';
import { Composer } from './Composer';
import { Kind, PracticeKind } from './PracticeKind';
import { Material } from './useMaterial';
import { Quiz } from './useQuiz';
import { ExamResult, TimedExam } from './useTimedExam';

const Length: React.FC<{ exam: TimedExam }> = ({ exam }) => (
  <div role="radiogroup" aria-label="Exam length" className="flex w-fit gap-2 rounded-full bg-tube p-2.5 sm:gap-4">
    {[5, 10, 20, 30].map(minutes => (
      <button key={minutes} type="button" role="radio" aria-checked={exam.minutes === minutes} aria-label={`${minutes} min`} onClick={() => exam.setMinutes(minutes)}
        className={cn('grid h-[64px] w-[64px] place-items-center rounded-full text-[22px] font-medium transition-colors duration-200 sm:h-[72px] sm:w-[72px]',
          exam.minutes === minutes ? 'bg-here text-on' : 'text-soft shadow-[inset_0_0_0_3px_rgb(var(--hollow))] hover:text-white')}>
        {minutes}
      </button>
    ))}
  </div>
);

const Result: React.FC<{ result: ExamResult; onAgain: () => void; onWeak: () => void }> = ({ result: { questions, answers, score }, onAgain, onWeak }) => {
  const missed = questions.filter(q => answers[q.id] !== q.correctIndex);
  return (
    <Card>
      <ResultHead score={score} total={questions.length} next={missed.length ? 'What you missed is in your weak topics' : 'All right. Move on to a new topic'} actions={<>
        {missed.length > 0 && <Button onClick={onWeak}>Weak topics</Button>}
        <Button variant={missed.length ? 'secondary' : 'primary'} onClick={onAgain}>Try again</Button>
      </>} />
      {missed.length > 0 && (
        <ol className="mt-8">
          {missed.map(q => (
            <li key={q.id} className="border-t border-line py-5 first:border-0">
              <h3 className="max-w-[36em] [overflow-wrap:anywhere]">{q.question}</h3>
              <p className="mt-1.5">Answer: <span className="font-medium">{q.options[q.correctIndex]}</span></p>
              <p className="text-muted">{answers[q.id] === undefined ? 'You skipped this one' : `You chose: ${q.options[answers[q.id]]}`}</p>
              {q.explanation && <p className="mt-1.5 max-w-[40em] text-muted">{q.explanation}</p>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
};

/** Legacy timed exam setup kept compatible until SubjectWorkspace finishes Phase 4. */
export const Exam: React.FC<{ material: Material; quiz: Quiz; exam: TimedExam; onWeak: () => void; onKind: (kind: Kind) => void }> = ({ material, quiz, exam, onWeak, onKind }) => {
  const kinds = <PracticeKind value="exam" onChange={onKind} />;
  const [writing, setWriting] = useState(false);
  const count = quiz.questions.length;
  if (exam.result) return <Result result={exam.result} onAgain={exam.clear} onWeak={onWeak} />;
  return count > 0 && !writing ? (
    <Card>
      <h2>Timed mock exam</h2>
      <div className="mt-5">{kinds}</div>
      <p className="mb-6 mt-6 text-muted">{count} questions, scored when you finish or when time runs out</p>
      <p className="mb-2 font-medium">Minutes</p>
      <Length exam={exam} />
      <div className="mt-7 flex flex-wrap gap-2">
        <Button className="max-sm:w-full" onClick={exam.start}>Start {exam.minutes}-minute exam</Button>
        <Button variant="secondary" className="max-sm:w-full" onClick={() => setWriting(true)}>Write new questions</Button>
      </div>
    </Card>
  ) : (
    <Composer
      material={material} title="Timed mock exam" action="Write exam" busy={quiz.busy} working="Writing your exam"
      onMake={async () => { if ((await quiz.write()).length) setWriting(false); }}
      aside={writing && <Button variant="secondary" className="max-sm:flex-1" onClick={() => setWriting(false)}>Cancel</Button>}
    >{kinds}</Composer>
  );
};
