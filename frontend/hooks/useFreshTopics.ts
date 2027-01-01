import { useCallback, useEffect, useState } from 'react';
import { getMastery, mapChapters } from '../services/masteryService';
import { refreshProgress } from './useSubjectProgress';

// Each set of notes is tried once per visit, so a failure is never repeated at the student's cost.
const tried = new Set<string>();

/**
 * Topics are read from the notes by the AI, so notes added later aren't in them by themselves. This
 * reads them again when the notes have changed, once none of them is still being processed.
 */
export const useFreshTopics = (subjectId: string | null, reading = false) => {
  const [updating, setUpdating] = useState(false);

  /** Resolves to whether the topics are up to date now. */
  const update = useCallback(async () => {
    if (!subjectId) return false;
    setUpdating(true);
    try {
      await mapChapters(subjectId);
      await refreshProgress();
      return true;
    } catch {
      return false; // the topics from before stay, and the page offers to try again
    } finally {
      setUpdating(false);
    }
  }, [subjectId]);

  useEffect(() => {
    if (!subjectId || reading) return;
    getMastery(subjectId).then(({ subjects: [subject] }) => {
      if (!subject?.has_notes || (subject.has_outline && !subject.outline_stale)) return;
      const notes = `${subjectId}:${subject.sources.map(s => s.id).sort().join()}`;
      if (tried.has(notes)) return;
      tried.add(notes);
      void update();
    }).catch(() => { /* asked again on the next visit */ });
  }, [subjectId, reading, update]);

  return { updating, update };
};
