import React from 'react';
import { cn } from '../../components/UIComponents';

export type Kind = 'quiz' | 'adaptive' | 'exam';

const KINDS: { id: Kind; title: string; note: string }[] = [
  { id: 'quiz', title: 'Quiz', note: '5 questions with explanations' },
  { id: 'adaptive', title: 'Adaptive quiz', note: '10 questions that get harder or easier' },
  { id: 'exam', title: 'Timed exam', note: 'Against the clock, marked at the end' },
];

/** The three ways to be tested, chosen in one place. */
export const PracticeKind: React.FC<{ value: Kind; onChange: (kind: Kind) => void }> = ({ value, onChange }) => (
  <div role="radiogroup" aria-label="Kind of practice" className="grid gap-1.5 rounded-[40px] bg-tube p-2 text-white md:grid-cols-3">
    {KINDS.map(({ id, title, note }) => {
      const on = id === value;
      return (
        <button key={id} type="button" role="radio" aria-checked={on} onClick={() => onChange(id)}
          className={cn('min-h-12 md:min-h-[68px] rounded-[32px] px-6 py-2.5 text-left transition-colors duration-200 focus-visible:outline-offset-[-3px] focus-visible:outline-white', on ? 'bg-here text-on' : 'hover:bg-white/5')}>
          <span className="block text-[18px] font-medium">{title}</span>
          <span className={cn('block text-[15px] leading-[1.3]', !on && 'text-soft max-md:hidden')}>{note}</span>
        </button>
      );
    })}
  </div>
);
