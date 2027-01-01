import React, { useRef, useState } from 'react';
import { Button, cn } from '../UIComponents';
import { confirmAction, notify } from '../Feedback';
import { MediaViewer } from '../GroupMedia';
import { ResourceViewer, SaveToSubjectDialog } from '../GroupResources';
import * as groups from '../../services/groupService';
import type { GroupAttachment, GroupDetail, GroupMessage, SharedResource } from '../../services/groupService';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import { SharePicker } from './SharePicker';
import { firstName, messageOf } from './parts';
import { usePendingFiles } from './usePendingFiles';
import type { GroupRoom } from './useGroupRoom';

const TYPING_EVERY_MS = 2500;
const SAVED_IN = { deck: 'Flashcards', quiz: 'Practice', summary: 'Summaries', document: 'Notes' };

/** Someone is in a meeting: who, and the way in. */
const MeetingBar: React.FC<{ names: string[]; onJoin: () => void }> = ({ names, onJoin }) => (
  <div className="flex items-center gap-3 rounded-card bg-wash py-2 pl-4 pr-2">
    <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full bg-here" />
    <p className="min-w-0 flex-1 truncate">
      <span className="font-medium">Meeting in progress</span>
      <span className="ml-2 text-[15px] text-muted">{names.slice(0, 3).join(', ')}{names.length > 3 && ` and ${names.length - 3} more`}</span>
    </p>
    <Button size="sm" onClick={onJoin}>Join</Button>
  </div>
);

interface GroupChatProps {
  group: GroupDetail;
  room: GroupRoom;
  me: string | null;
  mySubjects: { id: string; name: string }[];
  meeting: boolean;
  onMeet: () => void;
  className?: string;
}

/** One group's conversation, with the box to write in. Mount it with the group's id as its key. */
export const GroupChat: React.FC<GroupChatProps> = ({ group, room, me, mySubjects, meeting, onMeet, className }) => {
  const { live, messages } = room;
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null);
  const [viewing, setViewing] = useState<GroupAttachment | null>(null);
  const [open, setOpen] = useState<{ resource: SharedResource; from: string } | null>(null);
  const [saving, setSaving] = useState<{ message: GroupMessage; title: string; file?: GroupAttachment } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const files = usePendingFiles();
  const input = useRef<HTMLTextAreaElement>(null);
  const lastTyped = useRef(0);

  // Tell the group you're typing, at most every few seconds.
  const noteTyping = () => {
    if (Date.now() - lastTyped.current > TYPING_EVERY_MS) { lastTyped.current = Date.now(); live.send({ type: 'typing' }); }
  };

  const remove = async (message: GroupMessage) => {
    const ok = await confirmAction({ title: 'Delete this message?', message: message.attachments.length ? 'Its files are deleted too.' : 'Everyone in the group stops seeing it.', confirmLabel: 'Delete', danger: true });
    if (ok) room.remove(message.id);
  };

  const saveCopy = async (subjectId: string) => {
    if (!saving) return false;
    try {
      const saved = await groups.saveToSubject(group.id, saving.message.id, subjectId, saving.file?.id);
      const subject = mySubjects.find(s => s.id === subjectId)?.name ?? 'your subject';
      notify(`Saved to ${SAVED_IN[saved.kind]} in ${subject}${saved.kind === 'document' ? '. You can search it in a moment' : ''}`, 'success');
      return true;
    } catch (error) { notify(messageOf(error), 'error'); return false; }
  };

  return (
    <section
      aria-label="Chat"
      className={cn('relative min-h-0 min-w-0 flex-1 flex-col rounded-panel bg-panel', className)}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) files.add(e.dataTransfer.files); }}
    >
      {live.call.active && !meeting && <div className="shrink-0 p-2 lg:p-4 lg:pb-0"><MeetingBar names={live.call.participants.map(p => firstName(p.name))} onJoin={onMeet} /></div>}

      <MessageList
        group={group}
        messages={messages}
        me={me}
        onReact={room.react}
        onReply={message => { setReplyTo(message); input.current?.focus(); }}
        onDelete={remove}
        onResend={message => room.resend(message.local!)}
        onDiscard={message => room.discard(message.local!)}
        onOpenFile={(_, file) => setViewing(file)}
        onOpenResource={message => setOpen({ resource: message.resource!, from: message.user_id === me ? 'you' : message.author })}
        onSave={(message, title, file) => setSaving({ message, title, file })}
      />

      <Composer
        groupName={group.name}
        me={me}
        input={input}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        files={files}
        onSend={(text, picked) => room.send(text, picked, replyTo)}
        onShare={() => setSharing(true)}
        onTyping={noteTyping}
      />

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-panel bg-panel/95 p-8 text-center shadow-[inset_0_0_0_2px_rgb(var(--hereink))]">
          <p className="text-[20px] font-medium">Drop files to share with {group.name}</p>
        </div>
      )}

      {viewing && <MediaViewer groupId={group.id} file={viewing} onClose={() => setViewing(null)} />}
      {open && <ResourceViewer resource={open.resource} from={open.from} onClose={() => setOpen(null)} />}
      {saving && <SaveToSubjectDialog title={saving.title} subjects={mySubjects} onSave={saveCopy} onClose={() => setSaving(null)} />}
      {sharing && <SharePicker groupId={group.id} groupName={group.name} onShare={room.share} onClose={() => setSharing(false)} />}
    </section>
  );
};
