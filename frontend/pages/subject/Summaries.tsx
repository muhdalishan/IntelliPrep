import React, { lazy, Suspense } from 'react';
import { SavedSummaries } from '../../components/SavedSummaries';
import { TopicVideos } from '../../components/TopicVideos';
import { notify } from '../../components/Feedback';
import { Button } from '../../components/UIComponents';
import { Composer } from './Composer';
import { Earlier, WithEarlier } from './Earlier';
import { ResultPage } from './ResultPage';
import { Choice, Material } from './useMaterial';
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
  stacked?: boolean;
  embedded?: boolean;
}> = ({ subjectId, onAccount, material, summaries, onPractise, stacked = false, embedded = false }) => {
  const { reading, earlier, busy } = summaries;
  if (reading && !busy) {
    const copy = async () => {
      try { await navigator.clipboard.writeText(reading.content); notify('Summary copied', 'success'); }
      catch { notify("Couldn't copy the summary", 'error'); }
    };
    return (
      <ResultPage back="All summaries" onBack={summaries.close} title={reading.title} actions={<>
        <Button variant="secondary" onClick={copy}>Copy</Button>
        <Button onClick={() => onPractise(reading.notes?.length ? { picked: reading.notes, topic: reading.topic ?? '' } : { picked: [], topic: reading.topic ?? reading.title })}>Quiz me on this</Button>
      </>}>
        <div className="max-w-[44em] text-[16px] leading-[1.65] lg:text-[17px]">
          <Suspense fallback={<p className="whitespace-pre-wrap">{reading.content}</p>}><Markdown text={withBreaks(reading.content)} /></Suspense>
        </div>
        {reading.topic && <TopicVideos key={reading.topic} topic={reading.topic} className="mt-6" />}
      </ResultPage>
    );
  }
  const composer = (
    <Composer
      embedded={embedded}
      material={material}
      title="Make a summary"
      note="The key points, definitions and formulas from your notes"
      action="Summarise"
      onMake={() => summaries.make()}
      busy={busy}
      working="Writing your summary"
    />
  );
  if (embedded) return composer;
  const beside = onAccount
    ? <SavedSummaries subjectId={subjectId} refreshKey={summaries.version} onOpen={s => summaries.open({ title: s.title, content: s.content, notes: material.namesOf(s.source_document_ids) })} />
    : earlier.length > 0 && <Earlier title="Your summaries" items={earlier.map(s => {
      const title = s.title ?? (s.doc.join(', ') || 'Summary');
      return { id: s.id, title, note: s.date, action: 'Read', onOpen: () => summaries.open({ title, content: s.content, notes: s.doc }) };
    })} />;
  return <WithEarlier earlier={beside} stacked={stacked}>{composer}</WithEarlier>;
};
