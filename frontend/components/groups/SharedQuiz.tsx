import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button, ProgressBar } from '../UIComponents';
import { AnswerOptions } from '../study/AnswerOptions';
import { ResultHead } from '../study/ResultHead';
import { StepTube } from '../study/StepTube';
import type { SharedResource } from '../../services/groupService';

const MOST_DOTS = 14;

type Questions = Extract<SharedResource, { kind: 'quiz' }>['questions'];

/** A classmate's quiz: each answer is checked at once, and the score comes at the end. Nothing is saved. */
export const SharedQuiz: React.FC<{ questions: Questions }> = ({ questions }) => {
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<(number | null)[]>(() => questions.map(() => null));
  if (!questions.length) return <p className="py-6 text-muted">This quiz has no questions</p>;

  const right = questions.map((q, i) => chosen[i] === q.correct_index);
  const score = right.filter(Boolean).length;

  if (index >= questions.length) return (
    <div className="pb-4 pt-2">
      <ResultHead score={score} total={questions.length} next={score === questions.length ? 'All right. You know this' : 'Go over the ones you missed, then try again'}
        actions={<Button onClick={() => { setIndex(0); setChosen(questions.map(() => null)); }}>Try again</Button>} />
      <ol className="mt-8">
        {questions.map((q, i) => (
          <li key={i} className="flex gap-3 border-t border-line py-4">
            <span className="mt-0.5 shrink-0">
              {right[i] ? <Check className="h-5 w-5" aria-hidden="true" /> : <X className="h-5 w-5 text-hereink" aria-hidden="true" />}<span className="sr-only">{right[i] ? 'Right' : 'Wrong'}</span>
            </span>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h3>{i + 1}. {q.question}</h3>
              <p className="mt-1.5">Answer: <span className="font-medium">{q.options[q.correct_index]}</span></p>
              {q.explanation && <p className="mt-1.5 text-muted">{q.explanation}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );

  const q = questions[index], picked = chosen[index];
  return (
    <div className="grid gap-6 pb-4 pt-2 [container-type:inline-size]">
      <div className="grid gap-3">
        <p className="text-[15px] tabular-nums text-muted">Question {index + 1} of {questions.length}</p>
        {questions.length <= MOST_DOTS
          ? <StepTube label="Questions" steps={questions.map((_, i) => {
            const state = i === index ? 'now' : i < index ? (right[i] ? 'done' : 'missed') : 'ahead';
            return { state, label: `Question ${i + 1}${i < index ? (right[i] ? ', right' : ', wrong') : ''}` };
          })} />
          : <ProgressBar label="Questions answered" value={(index / questions.length) * 100} />}
      </div>
      <p className="text-[20px] font-medium leading-snug [overflow-wrap:anywhere]">{q.question}</p>
      <AnswerOptions key={index} options={q.options} chosen={picked} correct={picked === null ? undefined : q.correct_index}
        onChoose={i => setChosen(current => current.map((v, j) => (j === index ? i : v)))} />
      <p role="status" className="min-h-6 empty:hidden">
        {picked !== null && <><span className="font-medium">{right[index] ? 'Right. ' : 'Not quite. '}</span><span className="text-muted">{q.explanation}</span></>}
      </p>
      <Button className="justify-self-end" disabled={picked === null} onClick={() => setIndex(index + 1)}>{index === questions.length - 1 ? 'See score' : 'Next'}</Button>
    </div>
  );
};
