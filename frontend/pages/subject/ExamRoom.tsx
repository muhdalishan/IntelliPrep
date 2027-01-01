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
    <main className="ip-alone fixed inset-0 z-[100] overflow-y-auto bg-ground" aria-label="Timed mock exam">
      <div className="mx-auto flex min-h-full max-w-[880px] flex-col px-4 pb-10 pt-4 lg:px-10 lg:pt-8">
        <header className="mb-6 flex flex-wrap items-center gap-3 lg:mb-10">
          <p className="mr-auto min-w-0 truncate font-medium max-sm:w-full">{subject}, mock exam</p>
          <span role="timer" aria-label="Time left" className={cn('mr-auto flex h-[var(--control)] items-center rounded-full text-[20px] font-medium tabular-nums sm:mr-0', exam.secondsLeft <= 60 && 'bg-here px-4 text-on')}>
            {Math.floor(exam.secondsLeft / 60)}:{String(exam.secondsLeft % 60).padStart(2, '0')}
          </span>
          <Button variant="ghost" onClick={leave}>Leave exam</Button>
        </header>
        <StepTube label="Questions" onPick={setIndex} steps={questions.map((q, i) => {
          const answered = exam.answers[q.id] !== undefined;
          return { state: i === index ? 'now' : answered ? 'done' : 'ahead', label: `Question ${i + 1}${answered ? ', answered' : ''}`, content: i + 1 };
        })} />
        <p className="mt-7 text-muted">Question {index + 1} of {questions.length}</p>
        <h1 ref={heading} tabIndex={-1} className="mb-6 mt-3 max-w-[32em] text-[22px] leading-[1.3] outline-none [overflow-wrap:anywhere] lg:text-[26px]">{question.question}</h1>
        <AnswerOptions key={question.id} select options={question.options} chosen={exam.answers[question.id] ?? null} onChoose={i => exam.answer(question.id, i)} />
        <div className="mt-7 flex flex-wrap gap-2">
          {index > 0 && <Button variant="ghost" onClick={() => setIndex(index - 1)}>Back</Button>}
          {!last && <Button className="max-sm:flex-1" onClick={() => setIndex(index + 1)}>Next question</Button>}
          <Button variant={last ? 'primary' : 'ghost'} className={cn('ml-auto', last && 'max-sm:flex-1')} onClick={finish}>Finish exam</Button>
        </div>
      </div>
    </main>
  );
};
