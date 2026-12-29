import React, { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { Button, Card, cn, EmptyState, Field, IconButton, Input, Working } from './UIComponents';
import { notify } from './Feedback';
import { usePersistentState } from '../hooks/usePersistentState';
import { Explanation, SavedExplanation } from './study/Explanation';
import { explainImage, prepareImage } from '../services/multimodalService';

/** Photograph a diagram or handwritten equation and get it explained, with typeset maths. */
export const DiagramExplainer: React.FC<{ subjectId: string; subjectName: string }> = ({ subjectId, subjectName }) => {
  const [history, setHistory] = usePersistentState<SavedExplanation[]>(`ip_diagrams_${subjectId}`, () => []);
  const [question, setQuestion] = useState('');
  const [working, setWorking] = useState(false);
  const [openId, setOpenId] = useState<string | null>(() => history[0]?.id ?? null);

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
    if (openId === item.id) setOpenId(rest[0]?.id ?? null);
  };

  return (
    <div className={cn('grid items-start gap-5', history.length > 0 && 'xl:grid-cols-[minmax(0,1fr)_360px]')}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
        <Card>
          <h2>Explain a diagram or equation</h2>
          <p className="mt-1 text-muted">Take a photo and get it explained step by step</p>
          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-end">
            <Field label="Your question, if you have one" className="min-w-0 flex-1">
              <Input value={question} onChange={e => setQuestion(e.target.value)} maxLength={500} placeholder="Why does the current split here?" />
            </Field>
            <Button icon={Camera} isLoading={working} onClick={() => picker.current?.click()}>{working ? 'Reading the image' : 'Take or choose a photo'}</Button>
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" aria-label="Photo" onChange={handleFile} disabled={working} />
          </div>
          <p className="mt-3 text-[15px] text-muted">JPEG, PNG or WebP</p>
        </Card>

        <Card>
          {working ? <Working title="Reading your photo" note="This takes a few seconds" />
            : open ? <Explanation item={open} />
            : <EmptyState title="No explanations yet" note="Photos you have explained for this subject are kept here" />}
        </Card>
      </div>

      {history.length > 0 && (
        <Card className="min-w-0">
          <h2 className="mb-3">Earlier photos</h2>
          <ul className="-mx-3 grid max-h-[60vh] gap-1 overflow-y-auto">
            {history.map(item => (
              <li key={item.id} className={cn('flex items-center gap-1 rounded-card pr-1 transition-colors', item.id === openId ? 'bg-field' : 'hover:bg-field')}>
                <button type="button" aria-current={item.id === openId || undefined} onClick={() => setOpenId(item.id)} className="flex min-w-0 flex-1 items-center gap-3.5 rounded-card p-2.5 text-left">
                  <img src={item.thumbnail} alt="" className="h-14 w-14 shrink-0 rounded-[14px] object-cover" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 font-medium leading-snug">{item.title}</span>
                    <span className="text-[15px] text-muted">{item.date}</span>
                  </span>
                </button>
                <IconButton label={`Delete ${item.title}`} icon={Trash2} size="sm" onClick={() => remove(item)} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};
