import { useState } from 'react';
import { notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { generateGuessPaper, GuessPaperResult } from '../../services/aiService';
import { logStudyDay } from '../../services/studyStore';
import { savedAt } from '../../services/studyService';
import { Material } from './useMaterial';

export interface EarlierPrediction { id: string; doc: string[]; date: string; questions: number; result?: GuessPaperResult; title?: string }

/** Likely exam topics and questions, worked out from notes or a topic. */
export const usePredictions = (subjectId: string, subjectName: string, material: Material, weakTopics: string[]) => {
  const [result, setResult] = useState<{ title: string; result: GuessPaperResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [earlier, setEarlier] = usePersistentState<EarlierPrediction[]>(`ip_guesses_${subjectId}`, () => []);

  const make = async () => {
    if (!material.ready || busy) return;
    const title = material.titleFor('predictions');
    setBusy(true);
    const made = await generateGuessPaper(subjectName, material.source.text, material.source.focus, weakTopics);
    // The service answers a failure with no topics and the reason as its advice.
    if (!made.predictions.length) notify(made.strategicAdvice || "Couldn't predict topics. Try again", 'error');
    else {
      setResult({ title, result: made });
      logStudyDay();
      setEarlier(all => [{ id: crypto.randomUUID(), doc: material.picked, title, date: savedAt(new Date().toISOString()), questions: made.sampleQuestions.length, result: made }, ...all]);
    }
    setBusy(false);
  };

  return { result, open: setResult, close: () => setResult(null), busy, earlier, make };
};

export type PredictionsState = ReturnType<typeof usePredictions>;
