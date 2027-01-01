import { apiBlob, apiFetch, ApiError } from "./apiClient";
import { rememberedBy } from "./remembered";

export interface ExtractedDocument {
  filename: string;
  page_count: number;
  empty_pages: number[];
  chunk_count: number;
  text: string;
}

/** A document saved to an account subject and indexed for search. */
export interface StoredDocument {
  id: string;
  subject_id: string;
  filename: string;
  format: "pdf" | "text" | "pptx" | "audio" | "image";
  status: "uploaded" | "processing" | "completed" | "failed";
  failure_reason: string | null;
  page_count: number | null;
  empty_pages: number[];
  chunk_count: number;
  created_at: string;
  owned: boolean;
  /** A recording's or picture's text, returned once on upload. */
  transcript?: string | null;
}

export interface Citation {
  number: number;
  document_id: string;
  filename: string;
  page_start: number;
  page_end: number;
  excerpt: string;
  subject_id?: string | null;
  /** Which subject it's from; shown when searching every subject. */
  subject_name?: string;
}

export interface NotesAnswer {
  answer: string;
  in_notes: boolean;
  citations: Citation[];
  /** Questions the same notes can answer next. */
  follow_ups: string[];
}

/** An earlier question and answer, so a follow-up is understood in context. */
export interface NotesExchange {
  question: string;
  answer: string;
}

/** Slide decks and lecture recordings, read by the backend like PDFs. */
export const isDeck = (file: File) => /\.pptx$/i.test(file.name);
export const isWord = (file: File) => /\.docx$/i.test(file.name);
export const isRecording = (file: File) => file.type.startsWith("audio/") || /\.(mp3|m4a|wav|webm|ogg)$/i.test(file.name);
export const isPicture = (file: File) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);

/** Phones call every photo "image.jpg", and notes are told apart by name, so those get the time instead. */
export const withOwnName = (file: File): File => {
  if (!isPicture(file) || !/^(image|photo|blob)?(\.\w+)?$/i.test(file.name)) return file;
  const now = new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, "0")).join(".");
  return new File([file], `Photo ${now.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}.jpg`, { type: file.type });
};

/** Every kind of study file the app reads, for file pickers. */
export const STUDY_FILE_ACCEPT = ".pdf,.docx,.pptx,.txt,.md,.csv,.mp3,.m4a,.wav,.webm,.ogg,audio/*,image/*";

/** Files the search index accepts: PDFs, decks, recordings, pictures and plain text. */
export const isIndexable = (file: File) =>
  isPdf(file) || isWord(file) || isDeck(file) || isRecording(file) || isPicture(file) || /\.(txt|md|csv)$/i.test(file.name);

/** Saves a file to an account subject; the server makes it searchable in the background. */
export const uploadDocument = (subjectId: string, file: File) => {
  const form = new FormData();
  form.append("subject_id", subjectId);
  form.append("file", file);
  return apiFetch<StoredDocument>("/documents", { method: "POST", body: form });
};

const documents = rememberedBy((subjectId: string) =>
  apiFetch<StoredDocument[]>(`/documents?subject_id=${encodeURIComponent(subjectId)}`), { key: "documents" });
export const listDocuments = documents.ask;
export const lastDocuments = documents.last;

/** A stored document's text, for notes added on another device. */
export const documentText = (documentId: string) =>
  apiFetch<{ text: string }>(`/documents/${documentId}/text`).then(r => r.text);

/** The original file, as it was uploaded. */
export const documentFile = (documentId: string) => apiBlob(`/documents/${documentId}/file`);

export const deleteDocument = (documentId: string) =>
  apiFetch<void>(`/documents/${documentId}`, { method: "DELETE" });

/**
 * Answers a question only from indexed notes, with page citations: one subject's, or every
 * subject's when `subjectId` is null. Earlier exchanges make follow-up questions work.
 */
export const askNotes = (
  subjectId: string | null,
  question: string,
  history: NotesExchange[] = [],
  documentIds?: string[],
) =>
  apiFetch<NotesAnswer>("/rag/query", {
    method: "POST",
    body: JSON.stringify({
      subject_id: subjectId,
      question,
      history: history.slice(-6).map(e => ({ question: e.question.slice(0, 1000), answer: e.answer.slice(0, 6000) })),
      ...(subjectId !== null && documentIds !== undefined ? { document_ids: documentIds } : {}),
    }),
  });

export const isPdf = (file: File) =>
  file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

/** Sends a PDF, deck or recording to the backend and gets its text back (scanned pages read, recordings transcribed). Nothing is stored. */
export const extractPdf = async (file: File): Promise<ExtractedDocument> => {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<ExtractedDocument>("/documents/extract", { method: "POST", body: form });
};

/** Reads an uploaded file as study text: PDFs, decks, pictures and recordings go through the backend, text files are read here. */
export const readStudyFile = async (file: File): Promise<{ content: string; note?: string }> => {
  if (/\.(doc|ppt)$/i.test(file.name)) {
    throw new Error(`${file.name} is in an old Office format. Save it as ${/\.doc$/i.test(file.name) ? '.docx' : '.pptx'} or PDF, then upload that.`);
  }
  if (!isPdf(file) && !isWord(file) && !isDeck(file) && !isRecording(file) && !isPicture(file)) {
    return { content: await file.text() };
  }
  try {
    const doc = await extractPdf(file);
    const notes: string[] = [];
    if (doc.empty_pages.length && isPdf(file)) {
      notes.push(
        `${doc.empty_pages.length} of ${doc.page_count} pages had no readable text ` +
        `(pages ${doc.empty_pages.slice(0, 10).join(", ")}${doc.empty_pages.length > 10 ? ", …" : ""}). ` +
        "They may be blank, or too blurry to read."
      );
    }
    if (!doc.text.trim()) {
      throw new ApiError(422, isRecording(file)
        ? "No speech could be heard in this recording."
        : isWord(file) ? "This Word document has no text in it."
        : isDeck(file) ? "This deck has no text on its slides." : "No text could be read from this PDF. It may be fully scanned.");
    }
    if (doc.text.length > 60_000) {
      notes.push("This document is long; AI features currently read its first ~60,000 characters.");
    }
    return { content: doc.text, note: notes.join("\n\n") || undefined };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, "Can't reach the IntelliPrep server to read this file. Is the backend running?");
  }
};
