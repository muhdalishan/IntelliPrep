import { useEffect } from 'react';

let quiet = 0;

/** While cards or questions are being answered on a phone, the owl leaves, so it never covers an answer. */
export const useQuietOwl = (answering: boolean) => {
  useEffect(() => {
    if (!answering) return;
    quiet++;
    document.documentElement.setAttribute('data-answering', '');
    return () => { if (--quiet === 0) document.documentElement.removeAttribute('data-answering'); };
  }, [answering]);
};
