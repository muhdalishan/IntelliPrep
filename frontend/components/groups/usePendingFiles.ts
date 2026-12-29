import { useState } from 'react';
import { notify } from '../Feedback';
import { mediaKind } from '../GroupMedia';

export const MAX_FILES = 6;
export const MAX_BYTES = 10 * 1024 * 1024;

export interface Pending { id: string; file: File; preview: string | null }

/** Files waiting to be sent with the next message. */
export const usePendingFiles = () => {
  const [pending, setPending] = useState<Pending[]>([]);

  const add = (incoming: FileList | File[]) => {
    const files = Array.from(incoming);
    const room = MAX_FILES - pending.length;
    if (files.length > room) notify(`You can send up to ${MAX_FILES} files at once.`, 'info');
    const accepted: Pending[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      if (file.size > MAX_BYTES) { notify(`${file.name} is over 10 MB.`, 'error'); continue; }
      if (/\.(html?|svg|js|exe|bat|sh)$/i.test(file.name)) { notify(`${file.name} can't be shared here.`, 'error'); continue; }
      const kind = mediaKind(file.type, file.name);
      accepted.push({ id: `${file.name}-${file.size}-${Math.random()}`, file, preview: kind === 'image' || kind === 'video' ? URL.createObjectURL(file) : null });
    }
    if (accepted.length) setPending(current => [...current, ...accepted]);
  };

  const remove = (id: string) => {
    const item = pending.find(p => p.id === id);
    if (item?.preview) URL.revokeObjectURL(item.preview);
    setPending(current => current.filter(p => p.id !== id));
  };

  const clear = () => {
    pending.forEach(p => p.preview && URL.revokeObjectURL(p.preview));
    setPending([]);
  };

  return { pending, add, remove, clear };
};
