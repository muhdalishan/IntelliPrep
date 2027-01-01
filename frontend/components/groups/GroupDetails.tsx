import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RowMenu } from '../RowMenu';
import { Button, Card, cn } from '../UIComponents';
import { confirmAction } from '../Feedback';
import { FileCard, mediaKind, MediaViewer, Thumb } from '../GroupMedia';
import * as groups from '../../services/groupService';
import type { GroupAttachment, GroupDetail, GroupMember } from '../../services/groupService';
import { Avatar, shortDate } from './parts';
import type { GroupRoom } from './useGroupRoom';

const PREVIEWS = ['pdf', 'video'];
const MOST_PHOTOS = 9;
const MOST_FILES = 5;

const Section: React.FC<{ title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, note, action, children }) => (
  <section className="mt-7 first:mt-0">
    <div className="mb-1 flex min-h-9 items-center justify-between gap-3"><h3>{title}{note && <span className="ml-2 font-normal text-muted">{note}</span>}</h3>{action}</div>
    {children}
  </section>
);

const Subjects: React.FC<{ group: GroupDetail; room: GroupRoom; mine: { id: string; name: string }[]; me: string | null }> = ({ group, room, mine, me }) => {
  const navigate = useNavigate();
  const [choosing, setChoosing] = useState(false);
  const unshared = mine.filter(s => !group.subjects.some(shared => shared.id === s.id));
  return (
    <Section title="Shared subjects" action={unshared.length > 0 && <Button size="sm" variant="ghost" className="-mr-3.5" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>{choosing ? 'Cancel' : 'Share a subject'}</Button>}>
      {choosing && (
        <div role="group" aria-label="Pick a subject to share" className="animate-in mb-3 grid rounded-card bg-wash p-1">
          {unshared.map(s => (
            <button key={s.id} type="button" disabled={room.busy} onClick={() => { setChoosing(false); room.change(id => groups.shareSubject(id, s.id)); }}
              className="min-h-[var(--control)] rounded-item px-3 py-2 text-left leading-tight hover:bg-hollow/25 focus-visible:outline-offset-[-2px]">{s.name}</button>
          ))}
        </div>
      )}
      {!group.subjects.length ? <p className="text-muted">Members can open the notes and quizzes in a subject you share</p> : (
        <ul>
          {group.subjects.map(s => (
            <li key={s.id} className="flex items-center gap-2 border-t border-line py-2 first:border-0">
              <button type="button" onClick={() => navigate(`/subject/${s.id}`)} className="min-w-0 flex-1 rounded-item py-1 text-left leading-snug hover:underline hover:underline-offset-4">
                <span className="line-clamp-2 font-medium">{s.name}</span>
                <span className="block truncate text-[15px] text-muted">From {s.shared_by_name}{s.exam_date && `, exam ${shortDate(s.exam_date)}`}</span>
              </button>
              {(group.role === 'lead' || (me !== null && s.shared_by === me)) && (
                <RowMenu className="-mr-2" label={`More for ${s.name}`} items={[{ label: 'Unshare', disabled: room.busy, onSelect: () => void room.change(id => groups.unshareSubject(id, s.id)) }]} />
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
};

const Members: React.FC<{ group: GroupDetail; room: GroupRoom; me: string | null }> = ({ group, room, me }) => {
  const remove = async (member: GroupMember) => {
    const ok = await confirmAction({ title: `Remove ${member.full_name}?`, message: 'They lose access to the shared subjects and chat. They can rejoin with the invite code.', confirmLabel: 'Remove', danger: true });
    if (ok) room.change(id => groups.removeMember(id, member.user_id));
  };
  return (
    <Section title="Members" note={String(group.members.length)}>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {group.members.map(member => {
          const name = member.full_name || 'Student', you = member.user_id === me;
          const facts = [member.role === 'lead' && 'Lead', room.live.online.includes(member.user_id) && 'Online'].filter(Boolean);
          return (
            <li key={member.user_id} className="flex min-h-11 items-center gap-3">
              <Avatar name={name} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate">{name}{you && ' (you)'}</span>
                {facts.length > 0 && <span className="text-[15px] text-muted">{facts.join(', ')}</span>}
              </span>
              {group.role === 'lead' && member.role !== 'lead' && !you && <RowMenu className="-mr-2" label={`More for ${name}`} items={[{ label: 'Remove from group', danger: true, onSelect: () => void remove(member) }]} />}
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

const Files: React.FC<{ group: GroupDetail; files: GroupAttachment[] }> = ({ group, files }) => {
  const [viewing, setViewing] = useState<GroupAttachment | null>(null);
  const kind = (f: GroupAttachment) => mediaKind(f.content_type, f.filename);
  const photos = files.filter(f => kind(f) === 'image'), others = files.filter(f => kind(f) !== 'image');
  return (
    <Section title="Files" note={files.length ? String(files.length) : undefined}>
      {!files.length && <p className="text-muted">Photos and files sent in the chat show up here</p>}
      {photos.length > 0 && <div className="mb-2 grid grid-cols-3 gap-2">{photos.slice(-MOST_PHOTOS).reverse().map(file => <Thumb key={file.id} groupId={group.id} file={file} onOpen={() => setViewing(file)} className="aspect-square rounded-card" />)}</div>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">{others.slice(-MOST_FILES).reverse().map(file => <FileCard key={file.id} groupId={group.id} file={file} onPreview={PREVIEWS.includes(kind(file)) ? () => setViewing(file) : undefined} />)}</div>
      {viewing && <MediaViewer groupId={group.id} file={viewing} onClose={() => setViewing(null)} />}
    </Section>
  );
};

interface GroupDetailsProps {
  group: GroupDetail;
  room: GroupRoom;
  me: string | null;
  mySubjects: { id: string; name: string }[];
  copied: boolean;
  onCopy: () => void;
  onLeft: () => void;
  className?: string;
}

/** The invite code, shared subjects, members and files of one group. */
export const GroupDetails: React.FC<GroupDetailsProps> = ({ group, room, me, mySubjects, copied, onCopy, onLeft, className }) => {
  const files = useMemo(() => room.messages.flatMap(m => m.attachments ?? []), [room.messages]);
  const leave = async () => {
    const ok = await confirmAction({ title: `Leave ${group.name}?`, message: "You'll lose access to its shared subjects and chat.", confirmLabel: 'Leave group', danger: true });
    if (ok && await room.leave()) onLeft();
  };
  return (
    <Card role="region" aria-label="Group details" className={cn('min-h-0 overflow-y-auto lg:p-5', className)}>
      <Section title="Invite code">
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-[18px] font-medium tabular-nums tracking-[.06em]">{group.invite_code}</span>
          <Button size="sm" variant="secondary" aria-label="Copy invite code" onClick={onCopy}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
      </Section>
      <Subjects group={group} room={room} mine={mySubjects} me={me} />
      <Members group={group} room={room} me={me} />
      <Files group={group} files={files} />
      <Button variant="ghost" size="sm" className="-ml-3.5 mt-6 text-danger hover:text-danger" onClick={leave}>Leave group</Button>
    </Card>
  );
};
