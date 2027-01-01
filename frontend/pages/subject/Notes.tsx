import React from 'react';
import { Trash2, Upload } from 'lucide-react';
import { AskNotes } from '../../components/AskNotes';
import { Button, Card, EmptyState, IconButton, Row, SectionHead } from '../../components/UIComponents';
import { StoredDocument } from '../../services/documentService';
import { FileButton } from './FileButton';
import { Material } from './useMaterial';

const KINDS = 'PDF, PowerPoint, photos, audio or text, up to 25 MB';

const Status: React.FC<{ doc: StoredDocument }> = ({ doc }) => {
  const shared = doc.owned ? '' : ', shared with you';
  if (doc.status === 'failed') return <span className="text-danger">{doc.failure_reason || "Couldn't read this file"}{shared}</span>;
  if (doc.status !== 'completed') return <>Getting it ready{shared}</>;
  return <>{doc.page_count ? `Ready, ${doc.page_count} page${doc.page_count === 1 ? '' : 's'}` : 'Ready'}{shared}</>;
};

/** Every note in the subject in one list, whether it is on the account, in this browser, or both. */
export const Notes: React.FC<{ subjectId: string; onAccount: boolean; material: Material; onSummarise: (name: string) => void; onAdded: (name: string) => void }> = ({ subjectId, onAccount, material, onSummarise, onAdded }) => {
  const { files, documents, uploading } = material;
  const add = async (file: File) => { if (await material.addFile(file)) onAdded(file.name); };
  const upload = <FileButton icon={Upload} uploading={uploading} onFile={add}>Upload notes</FileButton>;
  const notes: { key: string; name: string; doc?: StoredDocument; note: React.ReactNode }[] = [
    ...files.filter(f => !documents.some(d => d.filename === f.name)).map(f => ({ key: f.name, name: f.name, note: `Added ${f.date}` })),
    ...documents.map(doc => ({ key: doc.id, name: doc.filename, doc, note: <Status doc={doc} /> })),
  ];
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Card>
        {notes.length ? <>
          <SectionHead title="Your notes" note={KINDS} action={upload} />
          <div>
            {notes.map(({ key, name, doc, note }) => (
              <Row key={key} title={<span className="line-clamp-2 [overflow-wrap:anywhere]">{name}</span>} note={note} className="gap-x-4">
                {(!doc || doc.status === 'completed') && <Button size="sm" variant="secondary" onClick={() => onSummarise(name)} aria-label={`Summarise ${name}`}>Summarise</Button>}
                {(!doc || doc.owned) && <IconButton size="sm" icon={Trash2} label={`Delete ${name}`} className="-mr-2" onClick={() => material.removeNote(name, doc)} />}
              </Row>
            ))}
          </div>
        </> : <EmptyState pose="reading" title="Add your lecture notes" note={`Slides, photos and recordings work too. ${KINDS}`} action={upload} />}
      </Card>
      <AskNotes subjectId={subjectId} enabled={onAccount} searchable={documents.some(d => d.status === 'completed')} />
    </div>
  );
};
