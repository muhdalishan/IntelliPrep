import { apiFetch, ApiError } from "./apiClient";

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
  format: "pdf" | "text" | "pptx" | "audio";
  status: "uploaded" | "processing" | "completed" | "failed";
  failure_reason: string | null;
  page_count: number | null;
  empty_pages: number[];
  chunk_count: number;
  created_at: string;
  owned: boolean;
  /** A recording's text, returned once on upload. */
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
export const isRecording = (file: File) => file.type.startsWith("audio/") || /\.(mp3|m4a|wav|webm|ogg)$/i.test(file.name);

/** Every kind of study file the app reads, for file pickers. */
export const STUDY_FILE_ACCEPT = ".pdf,.pptx,.txt,.md,.csv,.mp3,.m4a,.wav,.webm,.ogg,audio/*";

/** Files the search index accepts: PDFs, decks, recordings and plain text. */
export const isIndexable = (file: File) =>
  isPdf(file) || isDeck(file) || isRecording(file) || /\.(txt|md|csv)$/i.test(file.name);

/** Saves a file to an account subject; the server makes it searchable in the background. */
export const uploadDocument = (subjectId: string, file: File) => {
  const form = new FormData();
  form.append("subject_id", subjectId);
  form.append("file", file);
  return apiFetch<StoredDocument>("/documents", { method: "POST", body: form });
};

export const listDocuments = (subjectId: string) =>
  apiFetch<StoredDocument[]>(`/documents?subject_id=${encodeURIComponent(subjectId)}`);

/** A stored document's text, for notes added on another device. */
export const documentText = (documentId: string) =>
  apiFetch<{ text: string }>(`/documents/${documentId}/text`).then(r => r.text);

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

/** Reads an uploaded file as study text: PDFs, decks and recordings go through the backend, text files are read here. */
export const readStudyFile = async (file: File): Promise<{ content: string; note?: string }> => {
  if (!isPdf(file) && !isDeck(file) && !isRecording(file)) {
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
