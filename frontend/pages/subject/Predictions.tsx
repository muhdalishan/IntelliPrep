import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ExpandRow } from '../../components/study/ExpandRow';
import { Button } from '../../components/UIComponents';
import { GuessPaperResult } from '../../services/aiService';
import { Composer } from './Composer';
import { Earlier, WithEarlier } from './Earlier';
import { ResultPage } from './ResultPage';
import { Material } from './useMaterial';
import { PredictionsState } from './usePredictions';

const Result: React.FC<{ subjectId: string; result: GuessPaperResult; onPractice: (topic: string) => void }> = ({ subjectId, result, onPractice }) => {
  const navigate = useNavigate();
  const studio = (tool: 'flashcards' | 'summary', topic: string) => navigate(`/subject/${subjectId}?pane=studio&tool=${tool}&focus=${encodeURIComponent(topic)}`);
  return <>
    <ol>
      {result.predictions.map(p => (
        <ExpandRow key={p.topic} title={p.topic} note={`${p.probability} chance`}
          action={<Button size="sm" variant="ghost" className="-mr-3.5" onClick={() => onPractice(p.topic)} aria-label={`Practise ${p.topic}`}>Practise</Button>}>
          <p className="max-w-[40em] text-muted">{p.reason.replace(/\.\s*$/, '')}. About {p.estimatedWeight.replace(/^about\s+/i, '')} of the paper.</p>
          <div className="-ml-3.5 mt-2 flex flex-wrap">
            <Button size="sm" variant="ghost" onClick={() => studio('summary', p.topic)}>Summary</Button>
            <Button size="sm" variant="ghost" onClick={() => studio('flashcards', p.topic)}>Flashcards</Button>
          </div>
        </ExpandRow>
      ))}
    </ol>
    {result.strategicAdvice && <><h2 className="mb-2 mt-8">How to prepare</h2><p className="max-w-[40em]">{result.strategicAdvice}</p></>}
    {result.sampleQuestions.length > 0 && <>
      <h2 className="mb-2 mt-8">Questions to try</h2>
      <ol>
        {result.sampleQuestions.map(q => (
          <ExpandRow key={q.question} title={q.question} note={q.format}>
            <p className="max-w-[40em] whitespace-pre-wrap [overflow-wrap:anywhere]">{q.suggestedStructure}</p>
          </ExpandRow>
        ))}
      </ol>
    </>}
  </>;
};

/** Works out likely topics from the notes. A finished prediction opens on its own page. */
export const Predictions: React.FC<{ subjectId: string; material: Material; predictions: PredictionsState; onPractise: (topic: string) => void }> = ({ subjectId, material, predictions, onPractise }) => {
  const { result, busy, earlier } = predictions;
  if (result && !busy) return (
    <ResultPage back="All predictions" onBack={predictions.close} title="Likely exam topics" note={`Worked out from ${result.title}. An estimate, not a promise`}>
      <Result subjectId={subjectId} result={result.result} onPractice={onPractise} />
    </ResultPage>
  );
  return (
    <WithEarlier earlier={earlier.length > 0 && <Earlier title="Earlier predictions" items={earlier.map(p => {
      const title = p.title ?? (p.doc.join(', ') || 'Prediction');
      return { id: p.id, title, note: p.date, action: 'Open', onOpen: p.result ? () => predictions.open({ title, result: p.result! }) : undefined };
    })} />}>
      <Composer material={material} title="Likely topics" note="An estimate from your notes, not a promise" action="Predict topics" onMake={predictions.make} busy={busy} working="Working out likely topics" />
    </WithEarlier>
  );
};
