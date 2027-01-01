import { useEffect, useState } from 'react';
import { listGroups } from './groupService';

// Boards (sticky notes and drawing) are mostly used by study groups, so students who study on
// their own don't see the Board tab unless they switch it on in Settings.
const KEY = 'show_boards';
const EVENT = 'boards-preference-changed';

let inAGroup: Promise<boolean> | null = null;
let cachedOwner: string | null = null;

const currentOwner = () => localStorage.getItem('ip_owner') ?? localStorage.getItem('userEmail') ?? '';

/** Invalidates the cached group-membership check (call after joining/leaving a group or switching user). */
export const resetBoardsMembershipCache = () => {
  inAGroup = null;
  cachedOwner = null;
  window.dispatchEvent(new Event(EVENT));
};

const belongsToAGroup = () => {
  const owner = currentOwner();
  if (owner !== cachedOwner) {
    cachedOwner = owner;
    inAGroup = null;
  }
  return (inAGroup ??= listGroups().then(groups => groups.length > 0).catch(() => true));
};

/** The student's own choice, or null if they haven't made one. */
export const boardsChoice = (): boolean | null => {
  const value = localStorage.getItem(KEY);
  return value === null ? null : value === 'on';
};

export const setShowBoards = (show: boolean) => {
  localStorage.setItem(KEY, show ? 'on' : 'off');
  window.dispatchEvent(new Event(EVENT));
};

/** Whether to show Boards: the student's choice, otherwise only for members of a study group. */
export const useShowBoards = (): boolean => {
  const [show, setShow] = useState(() => boardsChoice() ?? false);
  useEffect(() => {
    let live = true;
    const update = () => {
      const choice = boardsChoice();
      if (choice !== null) setShow(choice);
      else void belongsToAGroup().then(member => { if (live) setShow(member); });
    };
    update();
    window.addEventListener(EVENT, update);
    return () => { live = false; window.removeEventListener(EVENT, update); };
  }, []);
  return show;
};
