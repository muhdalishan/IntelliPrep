import React from 'react';
import { SubjectMastery } from '../../services/masteryService';
import { Modal } from '../UIComponents';

/** The notes the map was made from. */
export const Sources: React.FC<{ sources: SubjectMastery['sources']; onClose: () => void }> = ({ sources, onClose }) => (
  <Modal title="Made from these notes" onClose={onClose}>
    <ul className="pb-3">
      {sources.map(s => (
        <li key={s.id} className="border-t border-line py-2.5 first:border-0">
          <span className="block [overflow-wrap:anywhere]">{s.filename}</span>
          {!s.in_map && <span className="text-[15px] text-muted">Not in the map yet</span>}
        </li>
      ))}
    </ul>
  </Modal>
);
