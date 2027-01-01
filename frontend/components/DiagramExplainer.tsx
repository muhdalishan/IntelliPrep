import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button, Card, Field, Input, Working } from './UIComponents';
import { notify } from './Feedback';
import { usePersistentState } from '../hooks/usePersistentState';
import { Explanation, SavedExplanation } from './study/Explanation';
import { SavedPanel, SavedRow } from './study/SavedPanel';
import { explainImage, prepareImage } from '../services/multimodalService';

/** Photograph a diagram or handwritten equation and get it explained, with typeset maths. */
export const DiagramExplainer: React.FC<{ subjectId: string; subjectName: string; initialOpenId?: string | null }> = ({ subjectId, subjectName, initialOpenId = null }) => {
  const [history, setHistory] = usePersistentState<SavedExplanation[]>(`ip_diagrams_${subjectId}`, () => []);
  const [question, setQuestion] = useState('');
  const [working, setWorking] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  useEffect(() => { if (initialOpenId) setOpenId(initialOpenId); }, [initialOpenId]);

  const picker = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWorking(true);
    try {
      const { blob, thumbnail } = await prepareImage(file);
      const explanation = await explainImage(blob, subjectName, question);
      const saved: SavedExplanation = {
        ...explanation,
        id: `img-${Date.now()}`,
        thumbnail,
        question: question.trim() || undefined,
        date: new Date().toLocaleDateString(),
      };
      setHistory(prev => [saved, ...prev].slice(0, 20));
      setOpenId(saved.id);
      setQuestion('');
    } catch (error) {
      notify(error instanceof Error ? error.message : "Couldn't explain this image.", 'error');
    } finally {
      setWorking(false);
    }
  };

  const open = history.find(h => h.id === openId);

  const remove = (item: SavedExplanation) => {
    const rest = history.filter(h => h.id !== item.id);
    setHistory(rest);
    if (openId === item.id) setOpenId(null);
  };

  return (
    <div className={history.length > 0 ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]' : 'grid'}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        <Card>
          <h2>Explain a diagram or equation</h2>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Your question (optional)" className="min-w-0 flex-1">
              <Input value={question} onChange={e => setQuestion(e.target.value)} maxLength={500} placeholder="Why does the current split here?" />
            </Field>
            <Button icon={Camera} isLoading={working} onClick={() => picker.current?.click()}>{working ? 'Reading' : 'Choose photo'}</Button>
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" aria-label="Photo" onChange={handleFile} disabled={working} />
          </div>
        </Card>
        {working ? <Card><Working title="Reading your photo" note="This takes a few seconds" /></Card> : open && <Card><Explanation item={open} /></Card>}
      </div>
      {history.length > 0 && (
        <SavedPanel title="Earlier photos">
          {history.map(item => <SavedRow key={item.id} title={item.title} note={item.date} action="Open" onOpen={() => setOpenId(item.id)} onDelete={() => remove(item)} />)}
        </SavedPanel>
      )}
    </div>
  );
};
