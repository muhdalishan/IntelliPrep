import React from 'react';
import { AskNotes, AskScope } from '../../components/AskNotes';
import { Citation } from '../../services/documentService';

interface AskPaneProps {
  subjectId: string;
  enabled: boolean;
  searchable: boolean;
  selectedDocumentIds?: string[];
  selectedCount: number;
  totalSources: number;
  onScopeChange: (scope: AskScope) => void;
  onOpenSources?: () => void;
  onCitationClick?: (citation: Citation) => void;
}

/** Center NotebookLM-style grounded Q&A pane wrapped cleanly inside the workspace surface. */
export const AskPane: React.FC<AskPaneProps> = ({
  subjectId,
  enabled,
  searchable,
  selectedDocumentIds,
  selectedCount,
  totalSources,
  onScopeChange,
  onOpenSources,
  onCitationClick,
}) => (
  <AskNotes
    bare
    subjectId={subjectId}
    enabled={enabled}
    searchable={searchable}
    selectedDocumentIds={selectedDocumentIds}
    selectedCount={selectedCount}
    totalSources={totalSources}
    onScopeChange={onScopeChange}
    onOpenSources={onOpenSources}
    onCitationClick={onCitationClick}
  />
);
