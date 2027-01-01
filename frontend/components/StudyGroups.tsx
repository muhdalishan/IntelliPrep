import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Info, Video, X } from 'lucide-react';
import { AppShell } from './AppShell';
import { Bone } from './Skeleton';
import { Button, Card, cn, EmptyState, IconButton } from './UIComponents';
import { apiFetch } from '../services/apiClient';
import { GroupSummary, lastGroups, listGroups, meetingStatus } from '../services/groupService';
import { listAccountSubjects } from '../services/workspaceService';
import { readAhead } from './groups/chats';
import { GroupChat } from './groups/GroupChat';
import { GroupDetails } from './groups/GroupDetails';
import { GroupForm, GroupFormKind } from './groups/GroupForm';
import { GroupsHome } from './groups/GroupsHome';
import { GroupSwitcher } from './groups/GroupSwitcher';
import { firstName, messageOf, plural } from './groups/parts';
import { GroupRoom, useGroupRoom } from './groups/useGroupRoom';

// The meeting (and its video library) loads only when someone opens a meeting.
const MeetingRoom = lazy(() => import('./Meeting').then(m => ({ default: m.MeetingRoom })));

/** Under the group's name: who is typing, else who is online, else who is in it. */
const statusLine = ({ group, live }: GroupRoom, me: string | null) => {
  if (!group) return null;
  const typing = Object.entries(live.typing).filter(([id]) => id !== me).map(([, t]) => firstName(t.name));
  if (typing.length) return `${typing.join(', ')} ${typing.length === 1 ? 'is' : 'are'} typing`;
  const online = live.online.filter(id => id !== me).length;
  const members = plural(group.members.length, 'member');
  return online ? `${online} online, ${members}` : members;
};

/** Shows every group. Without it, the page goes straight to the first one. */
const ALL = '/groups?all=1';

/** A chat on its way: bubbles from both sides. */
const ChatSkeleton: React.FC = () => (
  <Card role="status" aria-label="Opening the group" className="flex flex-1 flex-col justify-end gap-4">
    {['w-56', 'w-72', 'w-40 self-end', 'w-64', 'w-52 self-end'].map(shape => <Bone key={shape} className={cn('h-11 rounded-panel', shape)} />)}
    <Bone className="mt-2 h-12 w-full rounded-[24px]" />
  </Card>
);

/** Study groups: every group, or one group's chat with its details beside it. */
export const StudyGroups: React.FC<{ groupId?: string }> = ({ groupId }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [list, setList] = useState<GroupSummary[] | null>(() => lastGroups() ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [mySubjects, setMySubjects] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState<GroupFormKind | null>(null);
  const [details, setDetails] = useState(false);
  const [meeting, setMeeting] = useState(false);
  const [meetingsEnabled, setMeetingsEnabled] = useState(false);
  const [copied, setCopied] = useState(false);

  const loaded = useRef(false);
  const refreshList = useCallback(async () => {
    try {
      setList(await listGroups());
      loaded.current = true;
      setProblem(null);
    } catch (error) {
      if (!loaded.current) setProblem(messageOf(error));
    }
  }, []);
  useEffect(() => { refreshList(); }, [refreshList]);
  useEffect(() => { apiFetch<{ id: string }>('/auth/me').then(p => setMe(p.id)).catch(() => setMe(null)); }, []);
  useEffect(() => {
    listAccountSubjects().then(all => setMySubjects(all.filter(s => s.owned).map(s => ({ id: s.id, name: s.name })))).catch(() => setMySubjects([]));
  }, []);
  useEffect(() => {
    let active = true;
    meetingStatus()
      .then(s => { if (active) setMeetingsEnabled(!!s.enabled); })
      .catch(() => { if (active) setMeetingsEnabled(false); });
    return () => { active = false; };
  }, []);

  const room = useGroupRoom(groupId, me, refreshList);
  const { group, live } = room;

  // Once this chat is open, the others are read quietly, so switching to one doesn't wait.
  const others = list?.map(g => g.id).join() ?? '';
  const isOpen = Boolean(group);
  useEffect(() => {
    if (!isOpen || !others) return;
    let stopped = false;
    void readAhead(others.split(','), () => stopped);
    return () => { stopped = true; };
  }, [isOpen, others]);

  useEffect(() => { setDetails(false); }, [groupId]);
  // Leaving a group closes its meeting.
  useEffect(() => { setMeeting(false); }, [group?.id]);

  // Tell Ollie a message box is at the bottom, so its button moves out of the way.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('chat-composer', { detail: group ? (details ? 'beside-panel' : 'above') : false }));
    return () => { window.dispatchEvent(new CustomEvent('chat-composer', { detail: false })); };
  }, [group, details]);

  const copyCode = () => {
    if (!group) return;
    navigator.clipboard?.writeText(group.invite_code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const dialog = form && <GroupForm kind={form} onClose={() => setForm(null)} onDone={made => { setForm(null); refreshList(); navigate(`/groups/${made.id}`); }} />;

  if (!groupId && list?.length && !params.has('all')) return <Navigate to={`/groups/${list[0].id}`} replace />;
  if (!groupId) return (
    <AppShell title="Study groups" actions={list?.length ? (
      <div className="flex flex-row-reverse gap-2 max-lg:w-full max-lg:justify-end lg:flex-row">
        <Button variant="ghost" onClick={() => setForm('join')}>Join with a code</Button>
        <Button onClick={() => setForm('create')}>New group</Button>
      </div>
    ) : undefined}>
      <GroupsHome list={list} problem={problem} onRetry={() => { setProblem(null); refreshList(); }} onForm={setForm} />
      {dialog}
    </AppShell>
  );

  const name = group?.name ?? list?.find(g => g.id === groupId)?.name ?? 'Study group';
  const meetLabel = meeting ? 'In the meeting' : live.call.active ? 'Join the meeting' : 'Start a video meeting';
  const status = statusLine(room, me);
  return (
    <AppShell
      mode="fill"
      inlineActions
      title={(
        <span className="flex items-center gap-1">
          <IconButton size="sm" icon={ArrowLeft} label="Back to groups" className="-ml-3 text-ink xl:hidden" onClick={() => navigate(ALL)} />
          <span title={name} className="line-clamp-2 max-w-[calc(100vw-196px)] leading-[1.15] max-lg:text-[20px] lg:max-w-[calc(100vw-560px)] xl:line-clamp-1">{name}</span>
        </span>
      )}
      note={status && <span className="max-xl:pl-8">{status}</span>}
      actions={group && <>
        {meetingsEnabled && (
          <Button variant="secondary" className="max-lg:w-11 max-lg:px-0" title={meetLabel} aria-label={meetLabel} onClick={() => setMeeting(true)}>
            <Video className="h-5 w-5" strokeWidth={1.75} /><span className="max-lg:hidden">{meeting ? 'In meeting' : live.call.active ? 'Join meeting' : 'Meet'}</span>
          </Button>
        )}
        <IconButton icon={details ? X : Info} label={details ? 'Hide group details' : 'Show group details'} aria-expanded={details} onClick={() => setDetails(!details)} />
      </>}
    >
      <div className="flex min-h-0 flex-1 gap-5 max-lg:-mx-2 max-lg:-mb-2">
        {list && list.length > 0 && <GroupSwitcher list={list} current={groupId} onForm={setForm} className={cn('hidden', details ? '2xl:flex' : 'xl:flex')} />}
        {room.problem ? (
          <Card className="grid flex-1 place-items-center"><EmptyState pose="oops" title="This group didn't open" note={room.problem} action={<>
            <Button onClick={room.retry}>Try again</Button>
            <Button variant="secondary" onClick={() => navigate(ALL)}>All groups</Button>
          </>} /></Card>
        ) : !group ? (
          <ChatSkeleton />
        ) : (
          <>
            {/* Below xl the details take the chat's place; the chat stays mounted so a half-written message is kept. */}
            <GroupChat key={group.id} group={group} room={room} me={me} mySubjects={mySubjects} meeting={meeting} onMeet={() => setMeeting(true)} className={details ? 'hidden xl:flex' : 'flex'} />
            {details && <GroupDetails group={group} room={room} me={me} mySubjects={mySubjects} copied={copied} onCopy={copyCode} onLeft={() => navigate(ALL)} className="flex-1 xl:w-[340px] xl:flex-none" />}
          </>
        )}
      </div>
      {meetingsEnabled && meeting && group && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-[60] grid place-items-center bg-ground text-muted">Opening the meeting</div>}>
          <MeetingRoom groupId={group.id} groupName={group.name} live={live} onClose={() => setMeeting(false)} />
        </Suspense>
      )}
      {dialog}
    </AppShell>
  );
};
