-- Lets signed-in students use the tables. Older Supabase projects gave these rights to every new
-- table by themselves; newer ones don't, and then the app answers "permission denied".
-- Row-level security still decides which rows each student sees. Safe to run more than once.

grant usage on schema public to authenticated;

grant select on
  public.ai_usage,
  public.attempt_answers,
  public.notification_log,
  public.quiz_attempts,
  public.topic_results
to authenticated;

grant select, insert, update, delete on
  public.board_notes,
  public.canvases,
  public.class_slots,
  public.document_chunks,
  public.document_files,
  public.documents,
  public.exam_predictions,
  public.flashcard_decks,
  public.flashcard_reviews,
  public.flashcards,
  public.group_attachments,
  public.group_members,
  public.group_messages,
  public.group_reactions,
  public.group_subjects,
  public.past_paper_questions,
  public.past_papers,
  public.push_subscriptions,
  public.quizzes,
  public.storage_trash,
  public.study_groups,
  public.subject_outlines,
  public.subject_tasks,
  public.subjects,
  public.summaries,
  public.topic_chapters,
  public.weak_topics
to authenticated;

grant select, insert, delete on
  public.profiles,
  public.reminders
to authenticated;

grant usage, select on sequence public.admin_log_id_seq, public.flashcard_reviews_id_seq, public.group_messages_id_seq, public.notification_log_id_seq, public.topic_results_id_seq to authenticated;
