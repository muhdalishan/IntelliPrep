import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '../../components/Feedback';
import { getMastery, lastMastery, mapChapters, SubjectMastery } from '../../services/masteryService';

const reasonOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** What is known about the student in each subject, and mapping the open subject's chapters. */
export const useMastery = (wanted: string | null) => {
  const [subjects, setSubjects] = useState<SubjectMastery[] | null>(() => lastMastery()?.subjects ?? null);
  // Mapping costs AI credits, so what was remembered is never a reason to start it.
  const [fresh, setFresh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<string | null>(null);
  const autoMapped = useRef(new Set<string>());

  const load = useCallback(async () => {
    setError(null);
    try {
      setSubjects((await getMastery()).subjects);
      setFresh(true);
    } catch (e) {
      setError(reasonOf(e, 'Check your connection, then try again'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const map = useCallback(async (id: string) => {
    setMapping(id);
    try {
      await mapChapters(id);
      await load();
    } catch (e) {
      notify(reasonOf(e, "Couldn't map the chapters"), 'error');
    } finally {
      setMapping(null);
    }
  }, [load]);

  const subject = subjects?.find(s => s.subject_id === wanted) ?? subjects?.[0];

  // The first time a subject with notes is opened here, its chapters are mapped from the notes.
  useEffect(() => {
    if (!fresh || !subject?.has_notes || subject.has_outline || autoMapped.current.has(subject.subject_id)) return;
    autoMapped.current.add(subject.subject_id);
    map(subject.subject_id);
  }, [fresh, subject, map]);

  return { subjects, subject, error, load, map, mapping: Boolean(subject && mapping === subject.subject_id) };
};
