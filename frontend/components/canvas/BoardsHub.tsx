import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, Plus } from 'lucide-react';
import { BoardScope, BoardSummary, createBoard, deleteBoard, listBoards, nextChapterTitle, renameBoard } from '../../services/boardService';
import { confirmAction, notify } from '../Feedback';
import { Button, Card, cn, EmptyState, Field, Input, Modal, SectionHead } from '../UIComponents';
import { BoardCard } from './BoardCard';
import { StudyCanvas } from './StudyCanvas';

// A set of boards (a subject's, or the student's own): a page with a sketch of each board and, once
// a board is open, a tube of names to move between boards.

/** Adding a board: a name (Chapter N suggested), then it opens. */
const NewBoard: React.FC<{ suggestion: string; onCreate: (title: string) => Promise<void>; onCancel: () => void }> = ({ suggestion, onCreate, onCancel }) => {
  const [title, setTitle] = useState(suggestion);
  const [busy, setBusy] = useState(false);
  const form = useId();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try { await onCreate(title.trim()); } finally { setBusy(false); }
  };
  return (
    <Modal title="New board" onClose={onCancel} footer={<>
      <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      <Button type="submit" form={form} disabled={!title.trim()} isLoading={busy}>Create</Button>
    </>}>
      <form id={form} onSubmit={submit}>
        <Field label="Board name"><Input value={title} onChange={e => setTitle(e.target.value)} onFocus={e => e.target.select()} maxLength={80} placeholder="Chapter 3: Trees" /></Field>
      </form>
    </Modal>
  );
};

const Step: React.FC<{ label: string; icon: typeof ChevronLeft; disabled: boolean; onClick: () => void }> = ({ label, icon: Icon, disabled, onClick }) => (
  <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
    className="hidden h-11 w-11 shrink-0 place-items-center rounded-full text-soft transition-colors hover:text-white focus-visible:outline-offset-[-3px] focus-visible:outline-white disabled:opacity-35 sm:grid">
    <Icon className="h-5 w-5" strokeWidth={1.75} />
  </button>
);

/** Every board's name in a tube, the open one orange. */
const BoardStrip: React.FC<{ boards: BoardSummary[]; index: number; onOpen: (id: string | null) => void; onNew: () => void }> = ({ boards, index, onOpen, onNew }) => {
  const strip = useRef<HTMLDivElement>(null);
  const currentId = boards[index].id;
  useEffect(() => {
    strip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [currentId, boards.length]);
  const side = 'h-14 bg-panel hover:bg-field max-sm:w-14 max-sm:px-0';
  return (
    <nav aria-label="Boards" className="flex items-center gap-2">
      <Button variant="secondary" icon={LayoutGrid} className={side} aria-label="All boards" title="All boards" onClick={() => onOpen(null)}><span className="hidden sm:inline">All boards</span></Button>
      <div className="flex min-w-0 max-w-full rounded-full bg-tube p-1.5">
        <Step label="Previous board" icon={ChevronLeft} disabled={index <= 0} onClick={() => onOpen(boards[index - 1].id)} />
        <div ref={strip} className="no-scrollbar flex min-w-0 snap-x overflow-x-auto rounded-full">
          {boards.map(b => (
            <button key={b.id} type="button" onClick={() => onOpen(b.id)} aria-current={b.id === currentId ? 'page' : undefined}
              className={cn('h-11 max-w-[14rem] shrink-0 snap-start truncate rounded-full px-5 transition-colors focus-visible:outline-offset-[-3px] focus-visible:outline-white', b.id === currentId ? 'bg-here font-medium text-on' : 'text-soft hover:text-white')}>
              {b.title}
            </button>
          ))}
        </div>
        <Step label="Next board" icon={ChevronRight} disabled={index >= boards.length - 1} onClick={() => onOpen(boards[index + 1].id)} />
      </div>
      <Button variant="secondary" icon={Plus} className={cn(side, 'ml-auto')} aria-label="New board" title="New board" onClick={onNew}><span className="hidden sm:inline">New board</span></Button>
    </nav>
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
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setBoards(await listBoards(scope));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check your connection and try again');
    }
  }, [scope.subjectId, scope.remote]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setBoards(null); refresh(); }, [refresh]);

  const open = (id: string | null) => {
    moved.current = true;
    setOpenId(id);
    try { if (id) localStorage.setItem(memoryKey, id); else localStorage.removeItem(memoryKey); } catch { /* storage blocked */ }
    if (!id) refresh(); // fresh sketches on the way home
  };

  const index = boards?.findIndex(b => b.id === openId) ?? -1;
  const current = boards?.[index];

  // After switching (not on first load), bring the boards area to the top of the page.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const el = root.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [openId]);

  const create = async (title: string) => {
    try {
      const board = await createBoard(scope, title);
      setAdding(false);
      await refresh();
      open(board.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't add the board", 'error');
    }
  };

  const rename = async (board: BoardSummary, title: string) => {
    try {
      await renameBoard(scope, board.id, title);
      setBoards(list => list?.map(b => (b.id === board.id ? { ...b, title } : b)) ?? list);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't rename the board", 'error');
    }
  };

  const remove = async (board: BoardSummary) => {
    const everyone = scope.remote && scope.subjectId ? ' for everyone in your study groups' : '';
    const ok = await confirmAction({
      title: `Delete “${board.title}”?`,
      message: board.item_count
        ? `Its ${board.item_count} item${board.item_count === 1 ? '' : 's'} will be gone${everyone}. This can't be undone.`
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
      notify(e instanceof Error ? e.message : "Couldn't delete the board", 'error');
    }
  };

  const canDelete = (b: BoardSummary) => (boards?.length ?? 0) > 1 && (b.mine || ownsSubject || !scope.subjectId);

  if (error && !boards) {
    return <Card className={cn('grid place-items-center', className)}><EmptyState pose="oops" title="Couldn't load your boards" note={error} action={<Button onClick={refresh}>Try again</Button>} /></Card>;
  }
  if (!boards) return <div role="status" aria-label="Loading boards" className={cn('rounded-panel bg-panel', className)} />;

  const newBoard = <Button icon={Plus} onClick={() => setAdding(true)}>New board</Button>;
  return (
    <div ref={root} className={cn('flex min-h-0 scroll-mt-4 flex-col', className)}>
      {adding && <NewBoard suggestion={nextChapterTitle(boards.map(b => b.title))} onCreate={create} onCancel={() => setAdding(false)} />}
      {current ? (
        <>
          <BoardStrip boards={boards} index={index} onOpen={open} onNew={() => setAdding(true)} />
          <StudyCanvas
            key={current.id}
            board={{ boardId: current.id, subjectId: scope.subjectId, remote: scope.remote, foldNotes: !!scope.subjectId && index === 0 }}
            title={current.title}
            sharedNote={sharedNote}
            className="mt-3 flex-1"
          />
        </>
      ) : !boards.length ? (
        <Card className="grid flex-1 place-items-center"><EmptyState title="No boards yet" note="Make one for each chapter, with notes, drawings and pictures" action={newBoard} /></Card>
      ) : (
        <>
          <SectionHead title={`${boards.length} board${boards.length === 1 ? '' : 's'}`} note={sharedNote} action={newBoard} />
          <div className="grid gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
            {boards.map(b => <BoardCard key={b.id} board={b} canDelete={canDelete(b)} onOpen={() => open(b.id)} onRename={title => rename(b, title)} onDelete={() => remove(b)} />)}
          </div>
        </>
      )}
    </div>
  );
};
