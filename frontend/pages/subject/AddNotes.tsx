import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Field, Input, Modal, Textarea } from '../../components/UIComponents';
import { FileButton } from './FileButton';
import { Material } from './useMaterial';

/** Adds notes to the subject: a file, or text pasted in. */
export const AddNotes: React.FC<{ material: Material; size?: 'sm' }> = ({ material, size }) => {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const handleUpload = async (file: File) => {
    const ok = await material.addFile(file);
    if (ok) material.pick(file.name);
  };

  const handleSavePaste = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = noteBody.trim();
    if (!body || savingNote) return;
    setSavingNote(true);
    try {
      const fallbackName = `Note ${new Date().toLocaleDateString('en-GB').replace(/\//g, '-')}`;
      const sanitized = noteTitle
        .trim()
        .replace(/[^\w\s.-]+/g, '')
        .replace(/^\.+/, '')
        .slice(0, 60)
        .trim();
      const cleanTitle = sanitized || fallbackName;
      const filename = cleanTitle.endsWith('.txt') || cleanTitle.endsWith('.md') ? cleanTitle : `${cleanTitle}.txt`;
      const file = new File([body], filename, { type: 'text/plain' });
      const ok = await material.addFile(file);
      if (ok) {
        material.pick(file.name);
        setNoteTitle('');
        setNoteBody('');
        setPasteOpen(false);
      }
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <>
      <Button size={size} variant="ghost" onClick={() => setPasteOpen(true)}>Paste text</Button>
      <FileButton icon={Plus} uploading={material.uploading} onFile={handleUpload} size={size}>Add notes</FileButton>

      {pasteOpen && (
        <Modal
          title="Paste or write a note"
          onClose={() => setPasteOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setPasteOpen(false)}>Cancel</Button>
              <Button isLoading={savingNote} disabled={!noteBody.trim()} onClick={e => { void handleSavePaste(e); }}>
                Save note
              </Button>
            </>
          }
        >
          <form onSubmit={handleSavePaste} className="grid gap-4 pb-2">
            <Field label="Title (optional)">
              <Input value={noteTitle} onChange={e => setNoteTitle(e.target.value)} maxLength={60} placeholder="Week 4, deadlocks" />
            </Field>
            <Field label="Note">
              <Textarea rows={7} value={noteBody} onChange={e => setNoteBody(e.target.value)} placeholder="Paste or type it here" />
            </Field>
          </form>
        </Modal>
      )}
    </>
  );
};
