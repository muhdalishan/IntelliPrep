import React, { useState } from 'react';
import { Tube, TubeTopic } from '../../components/Tube';

const NAMES = ['Arrays', 'Linked lists', 'Stacks', 'Queues', 'Recursion', 'Big O', 'Binary search', 'Sorting', 'Trees', 'Binary search trees', 'Heaps', 'Hash tables', 'Graphs', 'Graph search', 'Shortest paths', 'Dynamic programming'];
const NOW = NAMES.indexOf('Hash tables');
const TOPICS: TubeTopic[] = NAMES.map((name, i) => ({ name, state: i < NOW ? 'done' : i === NOW ? 'next' : 'ahead' }));
const DAYS = 12;
const SAY = { done: 'learned', next: 'is up next', ahead: 'still to come' };

const examDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + DAYS);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
};

/** The same tube a student sees for each subject. Picking a circle names its topic. */
export const ExampleTube: React.FC = () => {
  const [exam] = useState(examDate);
  const [picked, setPicked] = useState(TOPICS[NOW]);
  const tube = { topics: TOPICS, examDate: exam, onPick: setPicked, label: 'Topics in Data Structures' };
  return (
    <>
      <div className="lg:hidden"><Tube {...tube} /></div>
      <div className="hidden lg:block"><Tube {...tube} big /></div>
      <div className="mt-6 flex flex-wrap justify-between gap-x-10 gap-y-1 text-[19px] lg:mt-7">
        <p aria-live="polite"><strong>{picked.name}</strong> <span className="text-muted">{SAY[picked.state]}</span></p>
        <p className="text-muted">Example: Data Structures, exam in {DAYS} days</p>
      </div>
    </>
  );
};
