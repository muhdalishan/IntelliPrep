import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { BoardSummary } from '../../services/boardService';
import { useTheme } from '../../services/theme';
import { cn, IconButton, Input } from '../UIComponents';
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
  canDelete: boolean;
  onOpen: () => void;
  onRename: (title: string) => Promise<void>;
  onDelete: () => void;
}> = ({ board, canDelete, onOpen, onRename, onDelete }) => {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(board.title);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [menu]);

  const saveTitle = async () => {
    setRenaming(false);
    const next = title.trim();
    if (next && next !== board.title) await onRename(next);
    else setTitle(board.title);
  };

  const item = 'flex h-11 w-full items-center rounded-[14px] px-3.5 text-left hover:bg-field disabled:opacity-50 disabled:hover:bg-transparent';
  return (
    <div className="min-w-0">
      <button type="button" onClick={onOpen} className="block w-full rounded-panel transition-opacity hover:opacity-90" aria-label={`Open ${board.title}`}>
        <BoardPreview items={board.preview} />
      </button>
      <div className="mt-3 flex items-start gap-2 pl-2">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <Input
              autoFocus value={title} maxLength={80} aria-label="Board name" className="h-10 bg-panel"
              onChange={e => setTitle(e.target.value)} onBlur={saveTitle}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(board.title); setRenaming(false); } }}
            />
          ) : <h3><button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-medium" title={board.title}>{board.title}</button></h3>}
          <p className="text-[16px] text-muted">{board.item_count === 0 ? 'Empty' : `${board.item_count} item${board.item_count === 1 ? '' : 's'}`}, edited {ago(board.updated_at)}</p>
        </div>
        <div ref={menuRef} className="relative">
          <IconButton size="sm" label={`More for ${board.title}`} icon={MoreHorizontal} aria-expanded={menu} className={cn('hover:bg-panel', menu && 'bg-panel text-ink')} onClick={() => setMenu(!menu)} />
          {menu && (
            <div className="animate-in absolute bottom-full right-0 z-20 mb-2 w-44 rounded-card bg-panel p-1.5 shadow-[0_8px_24px_rgba(0,0,0,.3)]">
              <button type="button" className={item} onClick={() => { setMenu(false); setRenaming(true); }}>Rename</button>
              <button type="button" className={cn(item, 'text-danger')} disabled={!canDelete} title={canDelete ? undefined : 'The only board, or one someone else made'} onClick={() => { setMenu(false); onDelete(); }}>Delete</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
