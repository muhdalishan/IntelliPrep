import React, { useEffect, useRef, useState } from 'react';
import { confirmAction } from '../../components/Feedback';
import { AnswerOptions } from '../../components/study/AnswerOptions';
import { StepTube } from '../../components/study/StepTube';
import { Button, cn } from '../../components/UIComponents';
import type { ExamRoomQuestion } from './useTimedExam';

interface ExamRoomController {
  secondsLeft: number;
  answers: Record<string, number>;
  answer: (questionId: string, option: number) => void;
  finish: () => void | Promise<void>;
}

/** The timed mock exam fills the screen, with nothing else on it. */
export const ExamRoom: React.FC<{ subject: string; questions: ExamRoomQuestion[]; exam: ExamRoomController; onLeave: () => void }> = ({ subject, questions, exam, onLeave }) => {
  const [index, setIndex] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [index]);
  const question = questions[index];
  if (!question) return null;
  const left = questions.filter(q => exam.answers[q.id] === undefined).length;
  const last = index === questions.length - 1;
  const leave = async () => {
    if (await confirmAction({ title: 'Leave this exam?', message: "Your answers so far won't be scored", confirmLabel: 'Leave exam', danger: true })) onLeave();
  };
  const finish = async () => {
    if (!left || await confirmAction({ title: 'Finish now?', message: `${left} question${left === 1 ? ' has' : 's have'} no answer`, confirmLabel: 'Finish exam' })) {
      await exam.finish();
    }
  };
  return (
    <main className="fixed inset-0 z-[100] overflow-y-auto bg-ground" aria-label="Timed mock exam">
      <div className="mx-auto flex min-h-full max-w-[1160px] flex-col px-4 pb-10 pt-4 lg:px-10 lg:pt-8">
        <header className="mb-8 flex flex-wrap items-center gap-3 lg:mb-14">
          <p className="mr-auto min-w-0 truncate font-medium max-sm:w-full">{subject}, mock exam</p>
          <span role="timer" aria-label="Time left" className={cn('mr-auto flex h-12 items-center rounded-full px-6 text-[22px] font-medium tabular-nums sm:mr-0', exam.secondsLeft <= 60 ? 'bg-here text-on' : 'bg-tube text-white')}>
            {Math.floor(exam.secondsLeft / 60)}:{String(exam.secondsLeft % 60).padStart(2, '0')}
          </span>
          <Button variant="secondary" className="bg-panel" onClick={leave}>Leave exam</Button>
        </header>
        <StepTube label="Questions" onPick={setIndex} steps={questions.map((q, i) => {
          const answered = exam.answers[q.id] !== undefined;
          return { state: i === index ? 'now' : answered ? 'done' : 'ahead', label: `Question ${i + 1}${answered ? ', answered' : ''}`, content: i + 1 };
        })} />
        <h1 ref={heading} tabIndex={-1} className="mb-7 mt-7 max-w-[24em] outline-none [overflow-wrap:anywhere] lg:mb-10 lg:mt-10 lg:text-[44px]">{question.question}</h1>
        <div className="[container-type:inline-size]">
          <AnswerOptions key={question.id} select options={question.options} chosen={exam.answers[question.id] ?? null} onChoose={i => exam.answer(question.id, i)} />
        </div>
        <div className="mt-7 flex flex-wrap gap-2">
          {index > 0 && <Button size="lg" variant="secondary" className="bg-panel max-sm:flex-1" onClick={() => setIndex(index - 1)}>Back</Button>}
          {!last && <Button size="lg" className="max-sm:flex-1" onClick={() => setIndex(index + 1)}>Next question</Button>}
          <Button size="lg" variant={last ? 'primary' : 'secondary'} className={cn('ml-auto', last ? 'max-sm:flex-1' : 'bg-panel max-sm:w-full')} onClick={finish}>Finish exam</Button>
        </div>
      </div>
    </main>
  );
};
