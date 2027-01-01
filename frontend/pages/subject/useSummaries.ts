import { useState } from 'react';
import { notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { summarise } from '../../services/aiService';
import { logStudyDay } from '../../services/studyStore';
import { listSummaries, savedAt, saveSummary, summariseDocuments } from '../../services/studyService';
import { Choice, Material } from './useMaterial';

export interface LocalSummary { id: string; doc: string[]; content: string; date: string; title?: string }
export interface Reading { title: string; topic?: string; content: string; /** The notes it was made from. */ notes?: string[] }

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const useSummaries = (subjectId: string, onAccount: boolean, material: Material) => {
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [earlier, setEarlier] = usePersistentState<LocalSummary[]>(`ip_summaries_${subjectId}`, () => []);

  /** Writes one summary of everything in `from` and opens it. Resolves to whether it worked. */
  const make = async (from: Choice, name = ''): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const named = name.trim();
      const title = named || material.titleFor('summary', from);
      const { focus, subjectId: account } = material.sourceOf(from);
      // Stored documents are summarised by the server, which cites their pages and keeps the summary.
      const ids = await material.documentIds(from.picked);
      const content = ids ? (await summariseDocuments(subjectId, ids, focus, named)).content : await summarise(await material.textFor(from.picked), focus, account);
      setReading({ title, topic: focus, content, notes: from.picked });
      logStudyDay();
      if (!onAccount) setEarlier(all => [{ id: crypto.randomUUID(), doc: from.picked, content, title, date: savedAt(new Date().toISOString()) }, ...all]);
      else if (!ids) await saveSummary(subjectId, title, content).catch(() => notify("The summary is ready but couldn't be saved. Copy it to keep it.", 'error'));
      setVersion(v => v + 1);
      return true;
    } catch (error) {
      notify(`Couldn't make the summary. ${error instanceof Error ? error.message : ''}`, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** A topic's summary: the one made before if there is one, so asking again costs nothing. */
  const openTopic = async (topic: string) => {
    if (busy) return;
    setReading(null);
    material.choose({ picked: [], topic });
    setBusy(true);
    const before = onAccount
      ? (await listSummaries(subjectId).catch(() => [])).find(s => same(s.title, topic))
      : earlier.find(s => same(s.title ?? '', topic));
    setBusy(false);
    if (before) setReading({ title: topic, topic, content: before.content });
    else await make({ picked: [], topic });
  };

  const removeLocal = (id: string) => setEarlier(all => all.filter(s => s.id !== id));

  return { reading, open: setReading, close: () => setReading(null), busy, version, earlier, make, openTopic, removeLocal };
};

export type SummariesState = ReturnType<typeof useSummaries>;
