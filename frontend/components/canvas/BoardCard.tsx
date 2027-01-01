import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BoardSummary } from '../../services/boardService';
import { useTheme } from '../../services/theme';
import { RowMenu } from '../RowMenu';
import { Input } from '../UIComponents';
import { ItemView } from './ItemView';
import { Item, unionRect } from './model';
import { paper } from './palette';

const noop = () => undefined;
const PREVIEW_W = 320;
const PREVIEW_H = 200;

const ago = (iso: string) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** A small sketch of a board, scaled to fit. */
const BoardPreview: React.FC<{ items: Item[] }> = ({ items }) => {
  const { theme } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(PREVIEW_W);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth || PREVIEW_W));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const bounds = useMemo(() => unionRect(items.map(i => ({ x: i.x, y: i.y, w: i.w, h: i.type === 'text' ? Math.max(i.h, i.fontSize * 1.3) : i.h }))), [items]);
  const fit = bounds ? Math.min((PREVIEW_W - 48) / Math.max(bounds.w, 1), (PREVIEW_H - 48) / Math.max(bounds.h, 1), 0.6) : 1;
  return (
    <div ref={box} className="pointer-events-none relative aspect-[8/5] w-full overflow-hidden rounded-[inherit]" style={paper(theme, 16, 1)} aria-hidden="true">
      {bounds && (
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ transform: `scale(${width / PREVIEW_W}) translate(${(PREVIEW_W - bounds.w * fit) / 2}px, ${(PREVIEW_H - bounds.h * fit) / 2}px) scale(${fit}) translate(${-bounds.x}px, ${-bounds.y}px)` }}
        >
          {items.map(item => <ItemView key={item.id} item={item} editing={false} fading={false} onText={noop} onMeasure={noop} onDoneEditing={noop} />)}
        </div>
      )}
    </div>
  );
};

/** One board on the boards page: what's on it, its name, and rename and delete. */
export const BoardCard: React.FC<{
  board: BoardSummary;
  /** Why this student can't delete it, such as "Only board". */
  keepBecause?: string;
  onOpen: () => void;
  onRename: (title: string) => Promise<void>;
  onDelete: () => void;
}> = ({ board, keepBecause, onOpen, onRename, onDelete }) => {
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(board.title);
  const saveTitle = async () => {
    setRenaming(false);
    const next = title.trim();
    if (next && next !== board.title) await onRename(next);
    else setTitle(board.title);
  };

  return (
    <div className="min-w-0">
      <button type="button" onClick={onOpen} className="block w-full rounded-panel transition-opacity hover:opacity-90" aria-label={`Open ${board.title}`}>
        <BoardPreview items={board.preview} />
      </button>
      <div className="mt-2 flex items-start gap-2 pl-1">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <Input
              autoFocus value={title} maxLength={80} aria-label="Board name" className="bg-panel"
              onChange={e => setTitle(e.target.value)} onBlur={saveTitle}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(board.title); setRenaming(false); } }}
            />
          ) : <h3><button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-medium" title={board.title}>{board.title}</button></h3>}
          <p className="text-[15px] text-muted">{board.item_count === 0 ? 'Empty' : `${board.item_count} item${board.item_count === 1 ? '' : 's'}`}, edited {ago(board.updated_at)}</p>
        </div>
        <RowMenu label={`More for ${board.title}`} items={[
          { label: 'Rename', onSelect: () => setRenaming(true) },
          { label: 'Delete', danger: true, disabled: Boolean(keepBecause), note: keepBecause, onSelect: onDelete },
        ]} />
      </div>
    </div>
  );
};
