import React, { useRef } from 'react';
import { Button } from '../../components/UIComponents';
import { STUDY_FILE_ACCEPT, withOwnName } from '../../services/documentService';

interface Picks { onFile: (file: File) => void; uploading: boolean }

const useFilePicker = (onFile: (file: File) => void) => {
  const input = useRef<HTMLInputElement>(null);
  return {
    choose: () => input.current?.click(),
    field: <input ref={input} type="file" accept={STUDY_FILE_ACCEPT} className="hidden" aria-label="Study file"
      onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(withOwnName(file)); }} />,
  };
};

/** A button that opens the file picker for notes, slides, pictures and recordings. */
export const FileButton: React.FC<Omit<React.ComponentProps<typeof Button>, 'onClick' | 'isLoading'> & Picks> = ({ onFile, uploading, children, ...props }) => {
  const { choose, field } = useFilePicker(onFile);
  return <><Button {...props} isLoading={uploading} onClick={choose}>{uploading ? 'Reading file' : children}</Button>{field}</>;
};

/** The same as a large tile. A file can also be dropped on it. */
export const FileTile: React.FC<Picks & { className?: string; children: React.ReactNode }> = ({ onFile, uploading, className, children }) => {
  const { choose, field } = useFilePicker(onFile);
  return (
    <>
      <button type="button" disabled={uploading} onClick={choose} className={className}
        onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file && !uploading) onFile(withOwnName(file)); }}>{children}</button>
      {field}
    </>
  );
};
