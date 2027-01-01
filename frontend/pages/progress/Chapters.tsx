import React, { useState } from 'react';
import { MessageCircle, Network, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { RowMenu } from '../../components/RowMenu';
import { Button, Modal, SectionHead } from '../../components/UIComponents';
import { ChapterMastery, SubjectMastery, TopicMastery } from '../../services/masteryService';
import { askNova } from './actions';
import { Dot, LABEL, TopicBar } from './status';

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

const TopicRow: React.FC<{ topic: TopicMastery; onPractise: (topic: string) => void; onAsk: (topic: string) => void }> = ({ topic, onPractise, onAsk }) => (
  <li className="flex items-center gap-2 border-t border-line py-3 first:border-0">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Dot status={topic.status} />
      <div className="min-w-0"><p className="[overflow-wrap:anywhere]">{topic.topic}</p><p className="text-[15px] text-muted">{historyOf(topic)}</p></div>
    </div>
    <Button size="sm" variant="ghost" className="text-ink" onClick={() => onPractise(topic.topic)}>Practise</Button>
    <RowMenu label={`More for ${topic.topic}`} className="-mr-2" items={[
      { label: 'Ask Ollie', icon: MessageCircle, onSelect: () => onAsk(topic.topic) },
    ]} />
  </li>
);

const standingOf = ({ topics, tested }: ChapterMastery) => {
  if (!tested) return 'Not tested yet';
  const learned = topics.filter(t => t.status === 'strong' || t.status === 'good').length;
  const work = topics.filter(t => t.status === 'weak' || t.status === 'shaky').length;
  return work ? `${learned} of ${topics.length} learned, ${work} to work on` : `${learned} of ${topics.length} learned`;
};

/** Every chapter as a tile. Opening one lists its topics and what is known about each. */
export const Chapters: React.FC<{ subject: SubjectMastery; mapping: boolean; onMap: () => void; onPractise: (topic: string) => void }> = ({ subject, mapping, onMap, onPractise }) => {
  const navigate = useNavigate();
  const { chapters, has_notes, has_outline, outline_stale } = subject;
  // Mapping is only on show while there is something new to map.
  const [open, setOpen] = useState<ChapterMastery | null>(null);
  const needsMap = has_notes && (!has_outline || outline_stale);
  return (
    <section className="mt-3">
      <SectionHead title="Chapters" className="mb-3 px-1" note={!has_notes && !has_outline ? 'From your quizzes. Add notes to see the rest' : undefined} action={(has_outline || has_notes) && (
        <div className="-mr-2 flex items-center gap-1">
          {(needsMap || mapping) && <Button size="sm" variant="secondary" isLoading={mapping} onClick={onMap}>{mapping ? 'Reading your notes' : has_outline ? 'Add new notes' : 'Map from notes'}</Button>}
          {has_outline && <RowMenu label="More for chapters" items={[
            { label: 'Mind map', icon: Network, onSelect: () => navigate(`/subject/${subject.subject_id}?tab=mindmap`) },
            ...(has_notes && !needsMap ? [{ label: 'Map again', icon: RefreshCw, disabled: mapping, onSelect: onMap }] : []),
          ]} />}
        </div>
      )} />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {chapters.map(chapter => (
          <li key={chapter.name}>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen(chapter)} className="flex h-full w-full flex-col rounded-card bg-panel p-5 text-left transition-colors duration-150 hover:bg-wash">
              <span className="font-medium [overflow-wrap:anywhere]">{chapter.name}</span>
              <span className="mb-5 mt-0.5 text-[15px] text-muted">{standingOf(chapter)}</span>
              <span className="mt-auto w-full"><TopicBar topics={chapter.topics} /></span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={open.name} note={standingOf(open)} onClose={() => setOpen(null)}>
          <ul>{open.topics.map(t => <TopicRow key={t.topic} topic={t} onPractise={topic => { setOpen(null); onPractise(topic); }} onAsk={topic => {
            setOpen(null);
            askNova(`Explain "${topic}" simply, then ask me one question on it.`);
          }} />)}</ul>
        </Modal>
      )}
    </section>
  );
};
