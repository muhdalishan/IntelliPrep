import React, { useCallback, useEffect, useState } from 'react';
import { Button } from './UIComponents';
import { confirmAction, notify } from './Feedback';
import { LoadState, SavedPanel, SavedRow } from './study/SavedPanel';
import { deleteSummary, listSummaries, SavedSummary, savedAt } from '../services/studyService';

/** Summaries saved to the account for this subject. */
export const SavedSummaries: React.FC<{
  subjectId: string;
  refreshKey: number;
  onOpen: (summary: SavedSummary) => void;
}> = ({ subjectId, refreshKey, onOpen }) => {
  const [summaries, setSummaries] = useState<SavedSummary[]>([]);
  const [state, setState] = useState<LoadState>('loading');

  const load = useCallback(() => {
    listSummaries(subjectId).then(list => { setSummaries(list); setState('ready'); }).catch(() => setState('failed'));
  }, [subjectId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const remove = async (summary: SavedSummary) => {
    const ok = await confirmAction({
      title: `Delete "${summary.title}"?`,
      message: 'This saved summary will be deleted.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteSummary(summary.id);
      setSummaries(list => list.filter(s => s.id !== summary.id));
    } catch (error) {
      notify(`Couldn't delete the summary. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  return (
    <SavedPanel title="Your summaries" state={state} empty="Summaries you make are kept here" onRetry={load}>
      {summaries.map(summary => (
        <SavedRow key={summary.id} title={summary.title} onDelete={() => remove(summary)}
          note={`${summary.cites_pages ? 'Cites pages, ' : ''}${savedAt(summary.created_at)}`}>
          <Button variant="secondary" size="sm" onClick={() => onOpen(summary)} aria-label={`Read ${summary.title}`}>Read</Button>
        </SavedRow>
      ))}
    </SavedPanel>
  );
};
