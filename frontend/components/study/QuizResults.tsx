import React from 'react';
import { Check, X } from 'lucide-react';
import { Button, Card, cn } from '../UIComponents';
import { askNova, ResultHead } from './ResultHead';
import type { AttemptResult, SavedQuiz } from '../../services/studyService';

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** A finished quiz: the score, what to go over, and every question explained. */
export const QuizResults: React.FC<{ quiz: SavedQuiz; result: AttemptResult; onAgain: () => void; onExit: () => void }> = ({ quiz, result, onAgain, onExit }) => {
  const byId = new Map(result.results.map(r => [r.question_id, r]));
  const missed = [...new Set(result.results.filter(r => !r.is_correct).map(r => r.topic))];
  const topics = list(missed.slice(0, 3));
  const fixed = result.fixed_topics ?? [];
  return (
    <Card>
      <ResultHead
        score={result.score}
        total={result.total}
        next={missed.length ? `Go over ${topics || 'the ones you missed'}, then try again` : 'All right. Move on to a new topic'}
        actions={missed.length ? (
          <>
            <Button onClick={() => askNova(`I just got questions wrong on ${topics} in the quiz "${quiz.title}". Explain it simply, then ask me one question to check I understand.`)}>Go over it with Nova</Button>
            <Button variant="secondary" onClick={onAgain}>Try again</Button>
            <Button variant="secondary" onClick={onExit}>Done</Button>
          </>
        ) : (
          <>
            <Button onClick={onExit}>Done</Button>
            <Button variant="secondary" onClick={onAgain}>Try again</Button>
          </>
        )}
      >
        {fixed.length > 0 && <p>Weak point{fixed.length === 1 ? '' : 's'} fixed: {list(fixed)}, three right in a row</p>}
        {result.new_weak_topics.length > 0 && <p>Added to weak topics: {list(result.new_weak_topics)}</p>}
      </ResultHead>

      <ol className="mt-8 lg:mt-10">
        {quiz.questions.map((q, i) => {
          const r = byId.get(q.id);
          if (!r) return null;
          return (
            <li key={q.id} className="flex gap-4 border-t border-line py-6 lg:gap-5">
              <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full text-on', r.is_correct ? 'bg-done' : 'bg-here')}>
                {r.is_correct ? <Check className="h-5 w-5" /> : <X className="h-5 w-5" />}
                <span className="sr-only">{r.is_correct ? 'Right' : 'Wrong'}</span>
              </span>
              <div className="min-w-0 max-w-[44em] pt-2 [overflow-wrap:anywhere]">
                <h3>{i + 1}. {q.question}</h3>
                <p className="mt-2">Answer: <span className="font-medium">{q.options[r.correct_index]}</span></p>
                {!r.is_correct && <p className="text-muted">You chose: {r.chosen_index === null ? 'skipped' : q.options[r.chosen_index]}</p>}
                {r.explanation && <p className="mt-2 text-muted">{r.explanation}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
};
