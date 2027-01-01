import { apiBlob, apiFetch } from "./apiClient";
import { rememberedBy } from "./remembered";

export interface GroupSummary {
  id: string;
  name: string;
  invite_code: string;
  role: "lead" | "member";
  member_count: number;
  subject_count: number;
}

export interface GroupMember {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  role: "lead" | "member";
  joined_at: string;
}

export interface SharedSubject {
  id: string;
  name: string;
  exam_date: string | null;
  shared_by: string;
  shared_by_name: string;
}

export interface GroupDetail {
  id: string;
  name: string;
  invite_code: string;
  role: "lead" | "member";
  members: GroupMember[];
  subjects: SharedSubject[];
}

export interface GroupAttachment {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  /** Voice notes: written out in the background after posting. */
  transcript?: string | null;
  transcript_status?: 'pending' | 'done' | 'failed' | null;
}

export interface ReplyRef {
  id: number;
  author: string;
  excerpt: string;
}

export interface Reaction {
  emoji: string;
  user_ids: string[];
}

export interface GroupMessage {
  id: number;
  user_id: string;
  author: string;
  body: string;
  created_at: string;
  attachments: GroupAttachment[];
  resource?: SharedResource | null;
  reply_to?: ReplyRef | null;
  reactions?: Reaction[];
}

export type ResourceKind = "document" | "quiz" | "deck" | "summary";

/** A copy of something shared from a subject, as it was when shared. */
export type SharedResource =
  | { kind: "quiz"; title: string; subject: string; questions: { question: string; options: string[]; correct_index: number; explanation: string; topic: string }[] }
  | { kind: "deck"; title: string; subject: string; cards: { front: string; back: string }[] }
  | { kind: "summary"; title: string; subject: string; content: string; cites_pages: boolean }
  | { kind: "document"; title: string; subject: string; pages: number | null };

export interface Shareable {
  kind: ResourceKind;
  id: string;
  title: string;
  subject_name: string;
  detail: string;
  created_at: string;
}

const post = <T>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

// Kept only while the page is open: group names and messages are other students' too.
const allGroups = rememberedBy(() => apiFetch<GroupSummary[]>("/groups"));
export const listGroups = () => allGroups.ask();
export const lastGroups = () => allGroups.last();
export const getGroup = (id: string) => apiFetch<GroupDetail>(`/groups/${id}`);
export const createGroup = (name: string) => post<GroupDetail>("/groups", { name });
export const joinGroup = (inviteCode: string) => post<GroupDetail>("/groups/join", { invite_code: inviteCode });
export const shareSubject = (groupId: string, subjectId: string) =>
  post<GroupDetail>(`/groups/${groupId}/subjects`, { subject_id: subjectId });
export const unshareSubject = (groupId: string, subjectId: string) =>
  apiFetch<GroupDetail>(`/groups/${groupId}/subjects/${subjectId}`, { method: "DELETE" });
export const removeMember = (groupId: string, userId: string) =>
  apiFetch<GroupDetail>(`/groups/${groupId}/members/${userId}`, { method: "DELETE" });
export const leaveGroup = (groupId: string) =>
  apiFetch<void>(`/groups/${groupId}/leave`, { method: "POST" });
export const listMessages = (groupId: string, after = 0) =>
  apiFetch<GroupMessage[]>(`/groups/${groupId}/messages?after=${after}`);
export const postMessage = (groupId: string, body: string, replyTo?: number | null) =>
  post<GroupMessage>(`/groups/${groupId}/messages`, { body, reply_to: replyTo ?? null });

/** Sends up to six files (10 MB each) with an optional caption. */
export const postFiles = (groupId: string, files: File[], body: string, replyTo?: number | null) => {
  const form = new FormData();
  files.forEach(file => form.append("files", file));
  form.append("body", body);
  if (replyTo) form.append("reply_to", String(replyTo));
  return apiFetch<GroupMessage>(`/groups/${groupId}/messages/files`, { method: "POST", body: form });
};
export const deleteMessage = (groupId: string, messageId: number) =>
  apiFetch<void>(`/groups/${groupId}/messages/${messageId}`, { method: "DELETE" });
export const fileBlob = (groupId: string, fileId: string) => apiBlob(`/groups/${groupId}/files/${fileId}`);

/** Adds your reaction, or takes it back if you already reacted with it. */
export const react = (groupId: string, messageId: number, emoji: string) =>
  post<Reaction[]>(`/groups/${groupId}/messages/${messageId}/reactions`, { emoji });

export interface SavedToSubject {
  kind: ResourceKind;
  id: string;
  subject_id: string;
  title: string;
}

/** Copies a shared item (or one file of a message) into one of your own subjects. */
export const saveToSubject = (groupId: string, messageId: number, subjectId: string, attachmentId?: string) =>
  post<SavedToSubject>(`/groups/${groupId}/messages/${messageId}/save`, {
    subject_id: subjectId,
    attachment_id: attachmentId ?? null,
  });

/** Whether video meetings are set up on the server (they need a Daily key). */
export const meetingStatus = () => apiFetch<{ enabled: boolean }>("/groups/meeting/status");

/** A short-lived pass into the group's private video room, for this live connection. */
export const meetingPass = (groupId: string, connection: string) =>
  post<{ url: string; token: string }>(`/groups/${groupId}/meeting/pass`, { connection });

export const listShareables = (groupId: string) => apiFetch<Shareable[]>(`/groups/${groupId}/shareables`);
export const shareResource = (groupId: string, kind: ResourceKind, id: string, comment = "") =>
  post<GroupMessage>(`/groups/${groupId}/messages/share`, { kind, id, comment });

/** Subjects saved only in this browser have short local ids; shared subjects need account ids. */
export const isAccountSubjectId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
