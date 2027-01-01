import React, { useId, useState } from 'react';
import { BoardsHub } from '../../components/canvas/BoardsHub';
import { Select } from '../../components/UIComponents';
import { SubjectSummary } from '../../hooks/useAllSubjects';
import { isAccountSubjectId } from '../../services/workspaceService';
import { read, remember } from './words';

/** The student's own boards for everything, or any one subject's. */
export const Boards: React.FC<{ subjects: SubjectSummary[]; /** Opened first, when a link asks for one subject's boards. */ first?: string }> = ({ subjects, first }) => {
  const [chosen, setChosen] = useState(() => first ?? read('ip_planner_board', 'mine'));
  const field = useId();
  const subject = subjects.find(s => s.id === chosen);
  const shared = Boolean(subject && isAccountSubjectId(subject.id));
  const choose = (id: string) => { setChosen(id); remember('ip_planner_board', id); };
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <label htmlFor={field} className="font-medium">Boards for</label>
        <Select id={field} value={subject?.id ?? 'mine'} onChange={e => choose(e.target.value)} className="w-64 max-w-full [&>select]:bg-panel">
          <option value="mine">All subjects</option>
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </div>
      <BoardsHub
        key={subject?.id ?? 'mine'}
        scope={{ subjectId: subject?.id ?? null, remote: !subject || shared }}
        sharedNote={!subject ? 'Only you can see these' : shared ? 'Shared with its study groups' : 'Kept in this browser'}
        ownsSubject={subject?.owned !== false}
        className="min-h-[max(600px,calc(100dvh-15rem))]"
      />
    </>
  );
};
