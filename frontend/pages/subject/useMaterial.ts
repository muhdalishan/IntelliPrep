import { useEffect, useState } from 'react';
import { confirmAction, notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { deleteDocument, documentText, isIndexable, isPicture, isRecording, lastDocuments, listDocuments, readStudyFile, StoredDocument, uploadDocument } from '../../services/documentService';
import { prepareImage } from '../../services/multimodalService';

/** What the server takes in one request, less a little for the names of the notes. */
const MOST_TEXT = 58_000;

export interface StudyFile { name: string; content: string; date: string }
/** What to make something from: some notes by name, a topic, or both. */
export interface Choice { picked: string[]; topic: string }

/**
 * Shared by everything the AI makes: the notes in this subject, the ones picked, and a typed topic.
 * `stored`: the account already has notes for this subject, maybe added on another device.
 */
export const useMaterial = (subjectId: string, subjectName: string, onAccount: boolean, stored: boolean) => {
  const [files, setFiles] = usePersistentState<StudyFile[]>(`ip_files_${subjectId}`, () => []);
  const [picked, setPicked] = useState<string[]>([]);
  const [topic, setTopicText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [documentsVersion, setDocumentsVersion] = useState(0);

  // Notes added on another device are on the account but not in this browser: they can be picked
  // too, and their text is fetched when they are.
  const [documents, setDocuments] = useState<StoredDocument[]>(() => (onAccount && lastDocuments(subjectId)) || []);
  const [listed, setListed] = useState(false);
  const account = documents.filter(d => d.status === 'completed');
  const [fetched, setFetched] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!onAccount) return;
    let live = true;
    listDocuments(subjectId).then(docs => { if (live) setDocuments(docs); }).catch(() => { /* this browser's notes still work */ })
      .finally(() => { if (live) setListed(true); });
    return () => { live = false; };
  }, [subjectId, onAccount, documentsVersion]);
  // Keep checking while a note is still being read.
  const processing = documents.some(d => d.status === 'processing' || d.status === 'uploaded');
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => setDocumentsVersion(v => v + 1), 3000);
    return () => window.clearInterval(timer);
  }, [processing]);
  const textOf = (name: string) => files.find(f => f.name === name)?.content || fetched[name];
  const missing = picked.filter(name => textOf(name) === undefined && account.some(d => d.filename === name));
  const wanted = missing.join('\n');
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    wanted.split('\n').forEach(name => {
      documentText(account.find(d => d.filename === name)!.id)
        .then(text => { if (live) setFetched(all => ({ ...all, [name]: text })); })
        .catch(() => { if (!live) return; notify(`Couldn't open ${name}. Try again`, 'error'); setPicked(all => all.filter(n => n !== name)); });
    });
    return () => { live = false; };
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps -- the names say which to fetch
  const choices = [...files.map(f => f.name), ...account.map(d => d.filename).filter(name => !files.some(f => f.name === name))]
    .filter((name, i, all) => all.indexOf(name) === i).map(name => ({ name, loading: missing.includes(name) }));

  const keep = (file: File, content: string) =>
    setFiles(all => [{ name: file.name, content, date: new Date().toLocaleDateString('en-GB') }, ...all.filter(f => f.name !== file.name)]);

  /** Reads a file into the subject. PDFs, decks and recordings are read by the server. */
  const addFile = async (chosen: File): Promise<boolean> => {
    let file = chosen;
    setUploading(true);
    if (isRecording(file)) notify(`Transcribing ${file.name}, this can take a minute`, 'info');
    try {
      const picture = isPicture(file);
      if (picture) {
        notify(`Reading ${file.name}`, 'info');
        file = new File([(await prepareImage(file)).blob], file.name, { type: 'image/jpeg' });
      }
      // A recording or picture in an account subject is read once, by the upload itself.
      if (onAccount && (picture || isRecording(file))) {
        const saved = await uploadDocument(subjectId, file);
        keep(file, saved.transcript || '');
        setDocumentsVersion(v => v + 1);
        notify(picture ? `${file.name} added` : `${file.name} transcribed and added`, 'success');
        return true;
      }
      const { content, note } = await readStudyFile(file);
      keep(file, content);
      notify(note || `${file.name} added`, note ? 'info' : 'success');
      // Account subjects also keep the document, so answers can cite its pages.
      if (onAccount && isIndexable(file)) {
        uploadDocument(subjectId, file)
          .then(() => setDocumentsVersion(v => v + 1))
          .catch(error => notify(`Couldn't save ${file.name} for search: ${error instanceof Error ? error.message : 'try again'}`, 'error'));
      }
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "This file couldn't be read.", 'error');
      return false;
    } finally {
      setUploading(false);
    }
  };

  /** Deletes a note everywhere it is kept: on the account and in this browser. */
  const removeNote = async (name: string, doc?: StoredDocument) => {
    const ok = await confirmAction({
      title: `Delete ${name}?`,
      message: doc ? 'It will no longer be searched or cited, for you or your groups.' : 'It will be removed from this subject.',
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    if (doc) {
      try { await deleteDocument(doc.id); }
      catch (error) { notify(error instanceof Error ? error.message : "Couldn't delete this note.", 'error'); return; }
      setDocuments(all => all.filter(d => d.id !== doc.id));
    }
    if (documents.some(d => d.id !== doc?.id && d.filename === name)) return; // another copy is still here
    setFiles(all => all.filter(f => f.name !== name));
    setPicked(all => all.filter(n => n !== name));
  };

  const togglePicked = (name: string) => setPicked(all => (all.includes(name) ? all.filter(n => n !== name) : [...all, name]));

  // With nothing picked, a topic in an account subject is taught from its uploaded notes (the
  // server finds the matching pages); otherwise from the topic alone.
  const sourceOf = (from: Choice) => ({
    text: from.picked.map(name => textOf(name) ?? '').join('\n\n'),
    focus: from.topic.trim() || undefined,
    subjectId: onAccount ? subjectId : undefined,
  });
  const choice: Choice = { picked, topic };
  const source = sourceOf(choice);

  /** The text of these notes joined, each cut to an equal share when they are too long together. */
  const textFor = async (names: string[]): Promise<string> => {
    const texts = await Promise.all(names.map(async name => {
      const doc = account.find(d => d.filename === name);
      return textOf(name) ?? (doc ? documentText(doc.id) : '');
    }));
    const share = Math.floor(MOST_TEXT / Math.max(1, names.length));
    const fits = texts.reduce((sum, text) => sum + text.length, 0) <= MOST_TEXT;
    return texts.map((text, i) => `${names.length > 1 ? `# ${names[i]}\n` : ''}${fits ? text : text.slice(0, share)}`).join('\n\n');
  };

  /** The stored documents behind the picked notes: all of them, or null. */
  const documentIds = async (names: string[] = picked): Promise<string[] | null> => {
    if (!onAccount || !names.length) return null;
    // Asked fresh, because a file uploaded a moment ago may have just become searchable.
    const docs = await listDocuments(subjectId).catch(() => [] as StoredDocument[]);
    const ids = names.map(name => docs.find(d => d.filename === name && d.status === 'completed')?.id);
    return ids.every(Boolean) ? (ids as string[]) : null;
  };

  /** A name for what gets made: the topic, else the notes, else the subject. */
  const titleFor = (kind: string, from: Choice = choice) => {
    const focus = from.topic.trim();
    if (focus) return focus.length > 80 ? `${focus.slice(0, 77)}…` : focus;
    return from.picked.length ? from.picked.join(', ') : `${subjectName} ${kind}`;
  };

  return {
    files, documents, stored,
    /** Every note there is to pick is known, including ones added on another device. */
    listed: !onAccount || listed,
    picked, topic, uploading, documentsVersion, choices, choice, source, sourceOf, addFile, removeNote, togglePicked, documentIds, textFor, titleFor,
    /** The names of stored documents, for the ones that can still be picked. */
    namesOf: (ids: string[]) => account.filter(d => ids.includes(d.id)).map(d => d.filename),
    pick: (name: string) => setPicked(all => (all.includes(name) ? all : [...all, name])),
    choose: (next: Choice) => { setPicked(next.picked); setTopicText(next.topic.slice(0, 500)); },
    /** Picked notes whose text is still on its way. */
    loading: missing.length > 0,
    setTopic: (text: string) => setTopicText(text.slice(0, 500)),
    ready: !missing.length && Boolean(source.text.trim() || source.focus),
  };
};

export type Material = ReturnType<typeof useMaterial>;
