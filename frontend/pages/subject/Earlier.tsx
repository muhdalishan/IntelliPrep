import React from 'react';
import { Button, Card, Row } from '../../components/UIComponents';

export interface EarlierItem { id: string; title: string; note: string; action: string; onOpen?: () => void }

/** Things made before, newest first. Shows nothing until there is one. */
export const Earlier: React.FC<{ title: string; items: EarlierItem[] }> = ({ title, items }) => items.length ? (
  <Card>
    <h2 className="mb-2">{title}</h2>
    <div className="max-h-[60vh] overflow-y-auto">
      {items.map(item => (
        <Row key={item.id} title={<span className="line-clamp-2 [overflow-wrap:anywhere]">{item.title}</span>} note={item.note} className="flex-nowrap gap-x-4 [&>div:first-child]:basis-0">
          <Button size="sm" variant="secondary" disabled={!item.onOpen} onClick={item.onOpen} aria-label={`${item.action} ${item.title}`}>{item.action}</Button>
        </Row>
      ))}
    </div>
  </Card>
) : null;

/** What the student works on, with what they made before beside it (or stacked inside a narrow pane). */
export const WithEarlier: React.FC<{ children: React.ReactNode; earlier?: React.ReactNode; stacked?: boolean }> = ({ children, earlier, stacked = false }) => (
  <div className={earlier && !stacked ? 'grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]' : 'grid items-start gap-5'}>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">{children}</div>
    {earlier && <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">{earlier}</div>}
  </div>
);
