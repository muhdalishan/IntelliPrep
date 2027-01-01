import React from 'react';
import { SavedPanel, SavedRow } from '../../components/study/SavedPanel';

export interface EarlierItem { id: string; title: string; note: string; action: string; onOpen?: () => void }

/** Things made before and kept in this browser, newest first. */
export const Earlier: React.FC<{ title: string; items: EarlierItem[] }> = ({ title, items }) => (
  <SavedPanel title={title}>
    {items.map(item => <SavedRow key={item.id} title={item.title} note={item.note} action={item.action} onOpen={item.onOpen} />)}
  </SavedPanel>
);

/** What the student works on, with what they made before beside it, if anything. */
export const WithEarlier: React.FC<{ children: React.ReactNode; earlier?: React.ReactNode }> = ({ children, earlier }) => (
  <div className="grid items-start gap-4 xl:has-[>:nth-child(2)]:grid-cols-[minmax(0,1fr)_380px]">
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">{children}</div>
    {earlier}
  </div>
);
