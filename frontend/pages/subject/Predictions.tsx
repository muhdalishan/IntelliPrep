import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PastPapers } from '../../components/PastPapers';
import { Badge, Button, TabBar } from '../../components/UIComponents';
import { GuessPaperResult } from '../../services/aiService';
import { Composer } from './Composer';
import { Earlier, WithEarlier } from './Earlier';
import { ResultPage } from './ResultPage';
import { Material } from './useMaterial';
import { PredictionsState } from './usePredictions';

const Result: React.FC<{ subjectId: string; result: GuessPaperResult; onPractice: (topic: string) => void }> = ({ subjectId, result, onPractice }) => {
  const navigate = useNavigate();
  const studio = (tool: 'flashcards' | 'summary', topic: string) => navigate(`/subject/${subjectId}?pane=studio&tool=${tool}&focus=${encodeURIComponent(topic)}`);
  return (
  <>
    <ol>
      {result.predictions.map(p => (
        <li key={p.topic} className="border-t border-line py-5 first:border-0 first:pt-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h3 className="text-[21px] [overflow-wrap:anywhere]">{p.topic}</h3>
            <Badge tone={p.probability === 'High' ? 'here' : 'quiet'}>{p.probability} chance</Badge>
            <div className="flex flex-wrap gap-1.5 sm:ml-auto">
              <Button size="sm" onClick={() => onPractice(p.topic)} aria-label={`Practice ${p.topic}`}>Quiz</Button>
              <Button size="sm" variant="secondary" onClick={() => studio('flashcards', p.topic)}>Flashcards</Button>
              <Button size="sm" variant="secondary" onClick={() => studio('summary', p.topic)}>Summary</Button>
            </div>
          </div>
          <p className="mt-1.5 max-w-[40em] text-muted">{p.reason.replace(/\.\s*$/, '')}. About {p.estimatedWeight.replace(/^about\s+/i, '')} of the paper.</p>
        </li>
      ))}
    </ol>
    {result.strategicAdvice && <><h2 className="mb-2 mt-8">How to prepare</h2><p className="max-w-[40em]">{result.strategicAdvice}</p></>}
    {result.sampleQuestions.length > 0 && <>
      <h2 className="mb-2 mt-10">Questions to try</h2>
      <ol>
        {result.sampleQuestions.map(q => (
          <li key={q.question} className="border-t border-line py-5 first:border-0">
            <h3 className="max-w-[36em] [overflow-wrap:anywhere]">{q.question}</h3>
            <p className="mt-1 text-muted">{q.format}</p>
            <details className="mt-3">
              <summary className="w-fit cursor-pointer rounded-item font-medium">How to answer it</summary>
              <p className="mt-2 max-w-[40em] whitespace-pre-wrap [overflow-wrap:anywhere]">{q.suggestedStructure}</p>
            </details>
          </li>
        ))}
      </ol>
    </>}
  </>
  );
};

type From = 'papers' | 'notes';
const FROM: { id: From; label: string }[] = [{ id: 'papers', label: 'From past papers' }, { id: 'notes', label: 'From your notes' }];

/** Two ways to predict, one at a time. A finished prediction opens on its own page. */
export const Predictions: React.FC<{ subjectId: string; onAccount: boolean; material: Material; predictions: PredictionsState; onPractise: (topic: string) => void; notesOnly?: boolean }> = ({ subjectId, onAccount, material, predictions, onPractise, notesOnly = false }) => {
  const { result, busy, earlier } = predictions;
  // Past papers need an account, so other subjects start with notes.
  const [chosen, setFrom] = useState<From | null>(null);
  const from: From = notesOnly ? 'notes' : busy ? 'notes' : chosen ?? (onAccount && !earlier.length ? 'papers' : 'notes');
  if (result && !busy) return (
    <ResultPage back="All predictions" onBack={() => { setFrom('notes'); predictions.close(); }} title="Likely exam topics" note={`Worked out from ${result.title}. An estimate, not a promise`}>
      <Result subjectId={subjectId} result={result.result} onPractice={onPractise} />
    </ResultPage>
  );
  return (
    <>
      {!notesOnly && <TabBar className="mb-5" label="Predict from" value={from} onChange={(id: From) => setFrom(id)} items={FROM} />}
      {from === 'papers' ? <PastPapers subjectId={subjectId} enabled={onAccount} /> : (
        <WithEarlier earlier={earlier.length > 0 && <Earlier title="Your predictions" items={earlier.map(p => {
          const title = p.title ?? (p.doc.join(', ') || 'Prediction');
          return { id: p.id, title, note: p.date, action: 'Open', onOpen: p.result ? () => predictions.open({ title, result: p.result! }) : undefined };
        })} />}>
          <Composer material={material} title="Likely topics from your notes" note="The topics your notes give the most weight to, with questions to try. An estimate, not a promise" action="Predict topics" onMake={predictions.make} busy={busy} working="Working out likely topics" />
        </WithEarlier>
      )}
    </>
  );
};
