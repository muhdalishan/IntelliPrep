import React, { lazy, Suspense } from 'react';
import { FileText } from 'lucide-react';
import { MakeCard } from '../../components/study/MakeCard';
import { SavedSummaries } from '../../components/SavedSummaries';
import { TopicVideos } from '../../components/TopicVideos';
import { notify } from '../../components/Feedback';
import { Button, Card, Working } from '../../components/UIComponents';
import { Earlier } from './Earlier';
import { ResultPage } from './ResultPage';
import { Choice, Material } from './useMaterial';
import { useNotesMaker } from './useNotesMaker';
import { SummariesState } from './useSummaries';

const Markdown = lazy(() => import('../../components/NovaMarkdown'));

/** Every line break the AI wrote is kept; Markdown alone would join the lines. */
const withBreaks = (text: string) => text.replace(/([^\n])\n(?=[^\n])/g, '$1  \n');

/** Either the summary being read, or the place to make one and find earlier ones. Never both. */
export const Summaries: React.FC<{
  subjectId: string;
  onAccount: boolean;
  material: Material;
  summaries: SummariesState;
  onPractise: (from: Choice) => void;
}> = ({ subjectId, onAccount, material, summaries, onPractise }) => {
  const { reading, earlier, busy } = summaries;
  const maker = useNotesMaker(material, {
    title: 'Summarise notes', note: 'Everything you tick becomes one summary',
    action: ({ notes }) => (notes.length > 1 ? `Summarise ${notes.length} notes` : 'Summarise'),
    onMake: summaries.make,
  });
  if (reading && !busy) {
    const copy = async () => {
      try { await navigator.clipboard.writeText(reading.content); notify('Summary copied', 'success'); }
      catch { notify("Couldn't copy the summary", 'error'); }
    };
    return (
      <ResultPage back="All summaries" onBack={summaries.close} title={reading.title} actions={<>
        <Button variant="ghost" onClick={copy}>Copy</Button>
        <Button onClick={() => onPractise(reading.notes?.length ? { picked: reading.notes, topic: reading.topic ?? '' } : { picked: [], topic: reading.topic ?? reading.title })}>Quiz me on this</Button>
      </>}>
        <div className="max-w-[44em] leading-[1.65]">
          <Suspense fallback={<p className="whitespace-pre-wrap">{reading.content}</p>}><Markdown text={withBreaks(reading.content)} /></Suspense>
        </div>
        {reading.topic && <TopicVideos key={reading.topic} topic={reading.topic} className="mt-6" />}
      </ResultPage>
    );
  }
  if (busy) return <Card><Working title={maker.count > 1 ? `Joining ${maker.count} notes into one summary` : 'Writing your summary'} note="This can take up to a minute" /></Card>;
  const made = onAccount
    ? <SavedSummaries subjectId={subjectId} refreshKey={summaries.version} onOpen={s => summaries.open({ title: s.title, content: s.content, notes: material.namesOf(s.source_document_ids) })} />
    : earlier.length > 0 && <Earlier title="Your summaries" items={earlier.map(s => {
      const title = s.title ?? (s.doc.join(', ') || 'Summary');
      return { id: s.id, title, note: s.date, action: 'Read', onOpen: () => summaries.open({ title, content: s.content, notes: s.doc }) };
    })} />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <MakeCard icon={FileText} title="Summaries" note="Join the notes of a chapter into one summary" action="Summarise notes" onMake={() => maker.open()} />
      {made}
      {maker.dialog}
    </div>
  );
};
