import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '../UIComponents';
import { confirmAction, notify } from '../Feedback';
import { StudyCanvas } from './StudyCanvas';
import { ItemView } from './ItemView';
import { Item, unionRect } from './model';
import {
  BoardScope, BoardSummary, createBoard, deleteBoard, listBoards, nextChapterTitle, renameBoard,
} from '../../services/boardService';

// A set of boards (a subject's, or the student's own): a home page with a card for each board and
// a sketch of what's on it, and, once a board is open, a strip of tabs to slide between boards.

const noop = () => undefined;
const PREVIEW_W = 320;
const PREVIEW_H = 200;

const ago = (iso: string) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** A small sketch of a board, scaled to fit its card. */
const BoardPreview: React.FC<{ items: Item[] }> = ({ items }) => {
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
  const fit = bounds ? Math.min((PREVIEW_W - 32) / Math.max(bounds.w, 1), (PREVIEW_H - 32) / Math.max(bounds.h, 1), 0.6) : 1;
  const card = width / PREVIEW_W;
  return (
    <div
      ref={box}
      className="pointer-events-none relative aspect-[8/5] w-full overflow-hidden"
      style={{ backgroundColor: '#fbfaf7', backgroundImage: 'radial-gradient(circle, #e2dfd9 1px, transparent 1.1px)', backgroundSize: '14px 14px' }}
      aria-hidden="true"
    >
      {bounds && (
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            transform: `scale(${card}) translate(${(PREVIEW_W - bounds.w * fit) / 2}px, ${(PREVIEW_H - bounds.h * fit) / 2}px) scale(${fit}) translate(${-bounds.x}px, ${-bounds.y}px)`,
          }}
        >
          {items.map(item => (
            <ItemView key={item.id} item={item} editing={false} fading={false} onText={noop} onMeasure={noop} onDoneEditing={noop} />
          ))}
        </div>
      )}
    </div>
  );
};

/** Adding a board: a name (Chapter N suggested), then it opens. */
const NewBoardForm: React.FC<{ suggestion: string; onCreate: (title: string) => Promise<void>; onCancel: () => void; compact?: boolean }> = ({ suggestion, onCreate, onCancel, compact }) => {
  const [title, setTitle] = useState(suggestion);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.select(); }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try { await onCreate(title.trim()); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className={cn('flex items-center gap-2', compact ? '' : 'w-full flex-col items-stretch')}>
      <label className="sr-only" htmlFor="new-board-title">Board name</label>
      <input
        ref={input}
        id="new-board-title"
        value={title}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') onCancel(); }}
        maxLength={80}
        placeholder="e.g. Chapter 3: Trees"
        className={cn('min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[13px] text-gray-900 outline-none focus:border-primary-500/70 dark:border-white/[.1] dark:bg-gray-900 dark:text-gray-100', compact ? 'h-8 w-44' : 'h-9 w-full')}
      />
      <div className="flex gap-2">
        <button type="submit" disabled={!title.trim() || busy} className={cn('inline-flex items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-3 text-[13px] font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900', compact ? 'h-8' : 'h-9 flex-1')}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Create
        </button>
        <button type="button" onClick={onCancel} className={cn('rounded-lg px-3 text-[13px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/[.06] dark:hover:text-white', compact ? 'h-8' : 'h-9')}>
          Cancel
        </button>
      </div>
    </form>
  );
};

const BoardCard: React.FC<{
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
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const saveTitle = async () => {
    setRenaming(false);
    const next = title.trim();
    if (next && next !== board.title) await onRename(next);
    else setTitle(board.title);
  };

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-gray-200 bg-white transition-[border-color,box-shadow] hover:border-gray-300 hover:shadow-md dark:border-white/[.08] dark:bg-white/[.02] dark:hover:border-white/[.16]">
      <button onClick={onOpen} className="block w-full text-left" aria-label={`Open ${board.title}`}>
        <BoardPreview items={board.preview} />
      </button>
      <div className="flex items-center gap-2 border-t border-gray-100 px-3.5 py-2.5 dark:border-white/[.06]">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <input
              autoFocus
              value={title}
              onChange={e => setTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(board.title); setRenaming(false); } }}
              maxLength={80}
              aria-label="Board name"
              className="h-7 w-full rounded-md border border-primary-500/60 bg-white px-2 text-[14px] font-medium text-gray-900 outline-none dark:bg-gray-900 dark:text-white"
            />
          ) : (
            <button onClick={onOpen} className="block max-w-full truncate text-left text-[14px] font-medium text-gray-900 hover:underline dark:text-gray-100">{board.title}</button>
          )}
          <p className="mt-0.5 text-[12px] text-gray-500 dark:text-gray-400">
            {board.item_count === 0 ? 'Empty' : `${board.item_count} item${board.item_count === 1 ? '' : 's'}`} · edited {ago(board.updated_at)}
          </p>
        </div>
        <div ref={menuRef} className="relative">
          <button
            onClick={() => setMenu(m => !m)}
            aria-label={`More for ${board.title}`}
            aria-expanded={menu}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/[.06] dark:hover:text-white"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {menu && (
            <div className="absolute bottom-full right-0 z-20 mb-1 w-40 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-white/[.1] dark:bg-gray-900">
              <button onClick={() => { setMenu(false); setRenaming(true); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/[.05]">
                <Pencil className="h-3.5 w-3.5" /> Rename
              </button>
              <button
                onClick={() => { setMenu(false); onDelete(); }}
                disabled={!canDelete}
                title={canDelete ? undefined : 'The only board, or one someone else made'}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-red-400 dark:hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const BoardsHub: React.FC<{
  scope: BoardScope;
  /** Shown beside the save status, e.g. "Shared with your study groups". */
  sharedNote?: string;
  /** Whether this student owns the subject (and so can delete any of its boards). */
  ownsSubject?: boolean;
  className?: string;
}> = ({ scope, sharedNote, ownsSubject = true, className }) => {
  const memoryKey = `ip_board_open_${scope.subjectId ?? 'mine'}`;
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(() => { try { return localStorage.getItem(memoryKey); } catch { return null; } });
  const [adding, setAdding] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setBoards(await listBoards(scope));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your boards.");
    }
  }, [scope.subjectId, scope.remote]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setBoards(null); refresh(); }, [refresh]);

  const open = (id: string | null) => {
    moved.current = true;
    setOpenId(id);
    try { if (id) localStorage.setItem(memoryKey, id); else localStorage.removeItem(memoryKey); } catch { /* storage blocked */ }
    if (!id) refresh(); // fresh sketches on the way home
  };

  const current = boards?.find(b => b.id === openId) ?? null;
  const index = current && boards ? boards.findIndex(b => b.id === current.id) : -1;

  // After switching (not on first load), bring the boards area to the top of the page.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const el = root.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [openId]);

  // Keep the open board's tab in view in the strip.
  useEffect(() => {
    strip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [openId, boards?.length]);

  const create = async (title: string) => {
    try {
      const board = await createBoard(scope, title);
      setAdding(false);
      await refresh();
      open(board.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't add the board.", 'error');
    }
  };

  const rename = async (board: BoardSummary, title: string) => {
    try {
      await renameBoard(scope, board.id, title);
      setBoards(list => list?.map(b => (b.id === board.id ? { ...b, title } : b)) ?? list);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't rename the board.", 'error');
    }
  };

  const remove = async (board: BoardSummary) => {
    const ok = await confirmAction({
      title: `Delete “${board.title}”?`,
      message: board.item_count
        ? `Its ${board.item_count} item${board.item_count === 1 ? '' : 's'} will be gone${scope.remote && scope.subjectId ? ' for everyone in your study groups' : ''}. This can't be undone.`
        : "It's empty. This can't be undone.",
      confirmLabel: 'Delete board',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteBoard(scope, board.id);
      if (openId === board.id) open(null);
      await refresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't delete the board.", 'error');
    }
  };

  const suggestion = nextChapterTitle(boards?.map(b => b.title) ?? []);
  const canDelete = (b: BoardSummary) => (boards?.length ?? 0) > 1 && (b.mine || ownsSubject || !scope.subjectId);

  if (error && !boards) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gray-200 p-10 text-center dark:border-white/[.08]', className)}>
        <p className="text-sm text-gray-700 dark:text-gray-200">{error}</p>
        <button onClick={refresh} className="text-[13px] font-medium text-primary-600 hover:underline dark:text-primary-400">Try again</button>
      </div>
    );
  }
  if (!boards) {
    return <div className={cn('flex items-center justify-center py-16 text-gray-400', className)}><Loader2 className="h-5 w-5 animate-spin" /></div>;
  }

  // An open board: tabs to slide between boards, then the canvas.
  if (current) {
    return (
      <div ref={root} className={cn('flex min-h-0 scroll-mt-4 flex-col gap-2.5', className)}>
        <nav aria-label="Boards" className="flex items-center gap-1.5">
          <button
            onClick={() => open(null)}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-[13px] font-medium text-gray-700 hover:border-gray-300 hover:text-gray-900 dark:border-white/[.08] dark:text-gray-200 dark:hover:text-white"
            title="See all boards"
          >
            <LayoutGrid className="h-4 w-4" /> <span className="hidden sm:inline">All boards</span>
          </button>
          <button
            onClick={() => index > 0 && open(boards[index - 1].id)}
            disabled={index <= 0}
            aria-label="Previous board"
            className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-30 dark:hover:bg-white/[.06] dark:hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div ref={strip} className="no-scrollbar flex min-w-0 flex-1 snap-x gap-1 overflow-x-auto scroll-smooth">
            {boards.map(b => (
              <button
                key={b.id}
                onClick={() => open(b.id)}
                aria-current={b.id === current.id ? 'page' : undefined}
                className={cn(
                  'h-9 max-w-[12rem] shrink-0 snap-start truncate rounded-xl px-3.5 text-[13px] font-medium transition-colors',
                  b.id === current.id
                    ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[.06] dark:hover:text-white',
                )}
              >
                {b.title}
              </button>
            ))}
          </div>
          <button
            onClick={() => index < boards.length - 1 && open(boards[index + 1].id)}
            disabled={index >= boards.length - 1}
            aria-label="Next board"
            className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-30 dark:hover:bg-white/[.06] dark:hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {adding ? (
            <NewBoardForm compact suggestion={suggestion} onCreate={create} onCancel={() => setAdding(false)} />
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-gray-300 px-3 text-[13px] font-medium text-gray-600 hover:border-gray-400 hover:text-gray-900 dark:border-white/[.15] dark:text-gray-300 dark:hover:text-white"
            >
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New board</span>
            </button>
          )}
        </nav>
        <StudyCanvas
          key={current.id}
          board={{ boardId: current.id, subjectId: scope.subjectId, remote: scope.remote, foldNotes: !!scope.subjectId && index === 0 }}
          title={current.title}
          sharedNote={sharedNote}
          className="flex-1"
        />
      </div>
    );
  }

  // Home: every board, and a card to add one.
  return (
    <div ref={root} className={cn('flex scroll-mt-4 flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gray-500 dark:text-gray-400">
          {boards.length} board{boards.length === 1 ? '' : 's'}{sharedNote ? ` · ${sharedNote}` : ''}. Make one for each chapter to keep track as you go.
        </p>
        {!adding && (
          <button onClick={() => setAdding(true)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gray-900 px-3.5 text-[13px] font-medium text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100">
            <Plus className="h-4 w-4" /> New board
          </button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {boards.map(b => (
          <BoardCard key={b.id} board={b} canDelete={canDelete(b)} onOpen={() => open(b.id)} onRename={t => rename(b, t)} onDelete={() => remove(b)} />
        ))}
        <div className={cn('flex min-h-[12rem] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-5 text-center transition-colors', adding ? 'border-primary-500/40 bg-primary-500/[.03]' : 'border-gray-200 hover:border-gray-300 dark:border-white/[.08] dark:hover:border-white/[.16]')}>
          {adding ? (
            <>
              <p className="text-[13px] font-medium text-gray-900 dark:text-white">Name the new board</p>
              <NewBoardForm suggestion={suggestion} onCreate={create} onCancel={() => setAdding(false)} />
            </>
          ) : (
            <button onClick={() => setAdding(true)} className="flex h-full w-full flex-col items-center justify-center gap-2 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white">
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-current/20 bg-gray-50 dark:bg-white/[.04]"><Plus className="h-5 w-5" /></span>
              <span className="text-[14px] font-medium">New board</span>
              <span className="text-[12px] text-gray-400">Next up: {suggestion}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
