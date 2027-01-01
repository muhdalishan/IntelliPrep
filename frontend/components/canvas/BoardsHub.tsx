import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { BoardScope, BoardSummary, createBoard, deleteBoard, listBoards, nextChapterTitle, renameBoard } from '../../services/boardService';
import { confirmAction, notify } from '../Feedback';
import { RowMenu } from '../RowMenu';
import { Button, Card, cn, EmptyState, Field, IconButton, Input, Modal, SectionHead } from '../UIComponents';
import { BoardCard } from './BoardCard';
import { StudyCanvas } from './StudyCanvas';

// A set of boards (a subject's, or the student's own): a page with a sketch of each board and, once
// a board is open, a menu of names to move between boards.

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

/** Back to every board, and the open board's name with the others in a menu. */
const BoardSwitcher: React.FC<{ boards: BoardSummary[]; current: BoardSummary; onOpen: (id: string | null) => void; onNew: () => void }> = ({ boards, current, onOpen, onNew }) => (
  <nav aria-label="Boards" className="flex items-center">
    <IconButton size="sm" icon={ArrowLeft} label="All boards" className="-ml-2" onClick={() => onOpen(null)} />
    <RowMenu align="left" label={`${current.title}, change board`} text={<span className="max-w-[60vw] truncate text-ink sm:max-w-[26rem]">{current.title}</span>} items={[
      ...boards.map(board => ({ label: board.title, checked: board.id === current.id, onSelect: () => { if (board.id !== current.id) onOpen(board.id); } })),
      { label: 'New board', icon: Plus, onSelect: onNew },
    ]} />
  </nav>
);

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

  const keepBecause = (b: BoardSummary) =>
    (boards?.length ?? 0) <= 1 ? 'Only board' : b.mine || ownsSubject || !scope.subjectId ? undefined : 'Not yours';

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
          <BoardSwitcher boards={boards} current={current} onOpen={open} onNew={() => setAdding(true)} />
          <StudyCanvas
            key={current.id}
            board={{ boardId: current.id, subjectId: scope.subjectId, remote: scope.remote, foldNotes: !!scope.subjectId && index === 0 }}
            title={current.title}
            sharedNote={sharedNote}
            className="mt-2 flex-1"
          />
        </>
      ) : !boards.length ? (
        <Card className="grid flex-1 place-items-center"><EmptyState title="No boards yet" note="Make one for each chapter" action={newBoard} /></Card>
      ) : (
        <>
          <SectionHead title={`${boards.length} board${boards.length === 1 ? '' : 's'}`} note={sharedNote} action={newBoard} />
          <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
            {boards.map(b => <BoardCard key={b.id} board={b} keepBecause={keepBecause(b)} onOpen={() => open(b.id)} onRename={title => rename(b, title)} onDelete={() => remove(b)} />)}
          </div>
        </>
      )}
    </div>
  );
};
