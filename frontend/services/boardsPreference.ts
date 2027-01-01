import { useEffect, useState } from 'react';

// Boards (sticky notes and drawing) are a tab in the planner, unless the student hides them in Settings.
const KEY = 'show_boards';
const EVENT = 'boards-preference-changed';

const shown = () => localStorage.getItem(KEY) !== 'off';

export const setShowBoards = (show: boolean) => {
  localStorage.setItem(KEY, show ? 'on' : 'off');
  window.dispatchEvent(new Event(EVENT));
};

export const useShowBoards = (): boolean => {
  const [show, setShow] = useState(shown);
  useEffect(() => {
    const update = () => setShow(shown());
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return show;
};
