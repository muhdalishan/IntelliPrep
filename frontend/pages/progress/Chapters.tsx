import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, cn, SectionHead } from '../../components/UIComponents';
import { ChapterMastery, SubjectMastery, TopicMastery } from '../../services/masteryService';
import { askNova, pct } from './actions';
import { Dot, LABEL, TopicTube } from './status';

const ago = (iso: string | null) => {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? ' today' : days === 1 ? ' yesterday' : ` ${days} days ago`;
};

const historyOf = (topic: TopicMastery) => {
  if (!topic.attempts) return LABEL.untested;
  const turn = topic.fixed ? ', turned around' : { improving: ', improving', slipping: ', slipping', steady: '' }[topic.trend];
  return `${LABEL[topic.status]}${turn}, ${topic.correct} of ${topic.attempts} right${topic.last_seen ? `, last${ago(topic.last_seen)}` : ''}`;
};

const TopicRow: React.FC<{ topic: TopicMastery; onPractise: (topic: string) => void }> = ({ topic, onPractise }) => (
  <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
    <div className="flex min-w-0 flex-1 basis-64 items-center gap-3.5">
      <Dot status={topic.status} />
      <div className="min-w-0"><p className="font-medium [overflow-wrap:anywhere]">{topic.topic}</p><p className="text-[16px] text-muted">{historyOf(topic)}</p></div>
    </div>
    <div className="flex gap-1 max-sm:pl-10">
      <Button size="sm" variant="secondary" onClick={() => onPractise(topic.topic)}>Practise</Button>
      <Button size="sm" variant="ghost" onClick={() => askNova(`Explain "${topic.topic}" simply, then ask me one question on it.`)}>Ask Nova</Button>
    </div>
  </li>
);

const Chapter: React.FC<{ chapter: ChapterMastery; startOpen: boolean; onPractise: (topic: string) => void }> = ({ chapter, startOpen, onPractise }) => {
  const [open, setOpen] = useState(startOpen);
  const list = useId();
  return (
    <li className="border-t border-line first:border-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={list} className="flex w-full items-center gap-4 rounded-item py-5 text-left">
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <span className="min-w-0 flex-1 basis-44">
            <span className="block text-[20px] font-medium leading-[1.3] [overflow-wrap:anywhere]">{chapter.name}</span>
            <span className="block text-[16px] text-muted">{chapter.tested ? `${LABEL[chapter.status]}, ${pct(chapter.score)}, ${chapter.tested} of ${chapter.total} tested` : `${chapter.total} not tested`}</span>
          </span>
          <span className="max-w-full max-sm:w-full"><TopicTube topics={chapter.topics} /></span>
        </span>
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-muted transition-transform duration-200 ease-settle', open && 'rotate-180')} strokeWidth={1.75} />
      </button>
      {open && <ul id={list} className="pb-4">{chapter.topics.map(t => <TopicRow key={t.topic} topic={t} onPractise={onPractise} />)}</ul>}
    </li>
  );
};

/** Every chapter and topic in the subject, with what is known about each. */
export const Chapters: React.FC<{ subject: SubjectMastery; mapping: boolean; onMap: () => void; onPractise: (topic: string) => void }> = ({ subject, mapping, onMap, onPractise }) => {
  const navigate = useNavigate();
  const { chapters, has_notes, has_outline, outline_stale } = subject;
  const first = chapters.find(c => c.name === subject.pathway[0]?.chapter) ?? chapters[0];
  const mapLabel = mapping ? 'Reading your notes' : !has_outline ? 'Map from notes' : outline_stale ? 'Add new notes' : 'Map again';
  return (
    <Card>
      <SectionHead title="Chapters" className="mb-2" note={!has_notes && !has_outline ? 'From your quizzes. Add notes to see the rest' : undefined} action={(has_outline || has_notes) && (
        <div className="flex flex-wrap gap-2">
          {has_outline && <Button size="sm" variant="secondary" onClick={() => navigate(`/subject/${subject.subject_id}?tab=mindmap`)}>Mind map</Button>}
          {has_notes && <Button size="sm" variant="secondary" isLoading={mapping} onClick={onMap}>{mapLabel}</Button>}
        </div>
      )} />
      <ul>{chapters.map(c => <Chapter key={c.name} chapter={c} startOpen={c === first} onPractise={onPractise} />)}</ul>
    </Card>
  );
};
