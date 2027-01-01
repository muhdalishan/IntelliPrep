import React from 'react';
import { Check, X } from 'lucide-react';
import { Disclosure } from '../Disclosure';
import { Button, Card } from '../UIComponents';
import { askNova, ResultHead } from './ResultHead';
import type { AttemptResult, SavedQuiz } from '../../services/studyService';

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** A finished quiz: the score, what to go over, and every question explained, the missed ones first. */
export const QuizResults: React.FC<{ quiz: SavedQuiz; result: AttemptResult; onAgain: () => void; onExit: () => void }> = ({ quiz, result, onAgain, onExit }) => {
  const byId = new Map(result.results.map(r => [r.question_id, r]));
  const missed = [...new Set(result.results.filter(r => !r.is_correct).map(r => r.topic))];
  const topics = list(missed.slice(0, 3));
  const fixed = result.fixed_topics ?? [];
  const marked = quiz.questions.flatMap((q, i) => { const r = byId.get(q.id); return r ? [{ q, r, number: i + 1 }] : []; });
  const right = marked.filter(m => m.r.is_correct);

  const questions = (items: typeof marked) => (
    <ol>
      {items.map(({ q, r, number }) => (
        <li key={q.id} className="flex gap-3 border-t border-line py-5 first:border-0">
          {r.is_correct ? <Check className="mt-0.5 h-5 w-5 shrink-0" aria-label="Right" /> : <X className="mt-0.5 h-5 w-5 shrink-0 text-hereink" aria-label="Wrong" />}
          <div className="min-w-0 max-w-[44em] [overflow-wrap:anywhere]">
            <h3>{number}. {q.question}</h3>
            <p className="mt-2">Answer: <span className="font-medium">{q.options[r.correct_index]}</span></p>
            {!r.is_correct && <p className="text-muted">You chose: {r.chosen_index === null ? 'skipped' : q.options[r.chosen_index]}</p>}
            {r.explanation && <p className="mt-2 text-muted">{r.explanation}</p>}
          </div>
        </li>
      ))}
    </ol>
  );

  return (
    <Card>
      <ResultHead
        score={result.score}
        total={result.total}
        next={missed.length ? `Go over ${topics || 'the ones you missed'}, then try again` : 'All right. Move on to a new topic'}
        actions={missed.length ? (
          <>
            <Button onClick={() => askNova(`I just got questions wrong on ${topics} in the quiz "${quiz.title}". Explain it simply, then ask me one question to check I understand.`)}>Go over it with Ollie</Button>
            <Button variant="ghost" onClick={onAgain}>Try again</Button>
            <Button variant="ghost" onClick={onExit}>Done</Button>
          </>
        ) : (
          <>
            <Button onClick={onExit}>Done</Button>
            <Button variant="ghost" onClick={onAgain}>Try again</Button>
          </>
        )}
      >
        {fixed.length > 0 && <p>Weak point{fixed.length === 1 ? '' : 's'} fixed: {list(fixed)}, three right in a row</p>}
        {result.new_weak_topics.length > 0 && <p>Added to weak topics: {list(result.new_weak_topics)}</p>}
      </ResultHead>

      <div className="mt-8">
        {questions(marked.filter(m => !m.r.is_correct))}
        {right.length > 0 && <Disclosure label="Questions you got right" status={String(right.length)} className="border-t border-line pt-2">{questions(right)}</Disclosure>}
      </div>
    </Card>
  );
};
