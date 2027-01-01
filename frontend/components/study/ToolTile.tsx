import React from 'react';
import { LucideIcon } from 'lucide-react';

/** One thing to open, with its icon and a few words on what is inside. */
export const ToolTile: React.FC<{ label: string; note: string; icon: LucideIcon; onOpen: () => void }> = ({ label, note, icon: Icon, onOpen }) => (
  <button type="button" onClick={onOpen} className="h-full w-full rounded-card bg-panel p-4 text-left transition-colors duration-150 hover:bg-wash">
    <Icon className="mb-4 h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
    <span className="block font-medium">{label}</span>
    <span className="block min-h-[1.5em] text-[15px] text-muted">{note}</span>
  </button>
);
