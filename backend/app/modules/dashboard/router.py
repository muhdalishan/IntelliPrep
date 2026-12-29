"""Aggregated dashboard: due cards, predictions, task counts, quiz scores, streak.

One request returns everything the "what should I study today?" screen needs. It only reads,
in the student's own session, so row-level security decides every number: their own subjects
and data, plus subjects shared with their groups. Flashcards, quiz scores and weak topics stay
personal even in shared subjects.
"""

from datetime import date, datetime
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import text

from app.core.streaks import local_today, study_streak
from app.db.session import UserDb, from_json

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


class NextExam(BaseModel):
    subject_id: UUID
    subject_name: str
    exam_date: date
    days_left: int


class TaskCounts(BaseModel):
    todo: int = 0
    learning: int = 0
    practiced: int = 0
    mastered: int = 0


class Prediction(BaseModel):
    subject_name: str
    topic_name: str
    confidence: float


class RecentDocument(BaseModel):
    id: UUID
    subject_id: UUID
    filename: str
    status: str
    created_at: datetime


class QuizScore(BaseModel):
    quiz_title: str
    subject_name: str
    score: int
    total: int
    submitted_at: datetime


class SubjectCount(BaseModel):
    subject_id: UUID
    count: int


class UpcomingReminder(BaseModel):
    id: UUID
    message: str
    due_at: datetime
    channel: str
    subject_name: str | None


class Dashboard(BaseModel):
    subjects: int
    next_exam: NextExam | None
    cards_due_today: int
    streak_days: int
    reviewed_today: bool
    tasks: TaskCounts
    top_predictions: list[Prediction]
    recent_documents: list[RecentDocument]
    upcoming_reminders: list[UpcomingReminder]
    weak_topics: int
    recent_quiz_scores: list[QuizScore]
    # Which subjects the due cards and weak topics are in, most first, so links open the right one.
    cards_due_by_subject: list[SubjectCount]
    weak_topics_by_subject: list[SubjectCount]
    cards_learned: int
    quizzes_taken: int


# Everything in one question: the database can be far away, and ten questions in a row add up.
_DASHBOARD = text(
    """
    select
      (select count(*) from subjects) as subjects,
      (select row_to_json(x) from (
        select id as subject_id, name as subject_name, exam_date from subjects
        where exam_date >= :today order by exam_date, name limit 1) x) as next_exam,
      -- Only the student's own cards: flashcards are personal even in shared subjects.
      (select count(*) from flashcards where user_id = (select auth.uid())
        and (next_review is null or next_review <= :today)) as due,
      (select coalesce(json_agg(x), '[]') from (
        select subject_id, count(*) as count from flashcards
        where user_id = (select auth.uid()) and (next_review is null or next_review <= :today)
        group by subject_id order by count(*) desc, subject_id) x) as due_by_subject,
      (select count(*) from flashcards
        where user_id = (select auth.uid()) and repetitions >= 3) as learned,
      (select count(*) from quiz_attempts where user_id = (select auth.uid())) as taken,
      (select coalesce(json_agg(distinct reviewed_on), '[]') from flashcard_reviews
        where user_id = (select auth.uid()) and reviewed_on > :since) as days,
      (select coalesce(json_object_agg(status, n), '{}') from (
        select status, count(*) as n from subject_tasks group by status) x) as tasks,
      (select coalesce(json_agg(x), '[]') from (
        select s.name as subject_name, p.topic_name, p.confidence
        from exam_predictions p join subjects s on s.id = p.subject_id
        order by p.confidence desc, p.rank limit 5) x) as predictions,
      (select coalesce(json_agg(x), '[]') from (
        select id, subject_id, filename, status, created_at from documents
        order by created_at desc limit 5) x) as documents,
      (select coalesce(json_agg(x), '[]') from (
        select id, message, due_at, channel, subject_name from reminders
        where status = 'pending' and due_at >= now() order by due_at limit 5) x) as reminders,
      (select count(*) from weak_topics where user_id = (select auth.uid())) as weak,
      (select coalesce(json_agg(x), '[]') from (
        select subject_id, count(*) as count from weak_topics
        where user_id = (select auth.uid())
        group by subject_id order by count(*) desc, subject_id) x) as weak_by_subject,
      (select coalesce(json_agg(x), '[]') from (
        select q.title as quiz_title, s.name as subject_name, a.score, a.total, a.submitted_at
        from quiz_attempts a join quizzes q on q.id = a.quiz_id
        join subjects s on s.id = q.subject_id
        where a.user_id = (select auth.uid()) order by a.submitted_at desc limit 5) x) as scores
    """
)


@router.get("")
async def dashboard(db: UserDb) -> Dashboard:
    zone = (await db.execute(text("select timezone from profiles"))).scalar()
    today = local_today(zone)  # the student's own date, like the flashcard queue
    since = date.fromordinal(today.toordinal() - 400)
    row = (await db.execute(_DASHBOARD, {"today": today, "since": since})).one()

    exam = from_json(row.next_exam)
    days = {date.fromisoformat(day) for day in from_json(row.days)}
    return Dashboard(
        subjects=row.subjects,
        next_exam=NextExam(**exam, days_left=(date.fromisoformat(exam["exam_date"]) - today).days)
        if exam
        else None,
        cards_due_today=row.due,
        streak_days=study_streak(days, today),
        reviewed_today=today in days,
        tasks=TaskCounts(**from_json(row.tasks)),
        top_predictions=from_json(row.predictions),
        recent_documents=from_json(row.documents),
        upcoming_reminders=from_json(row.reminders),
        weak_topics=row.weak,
        recent_quiz_scores=from_json(row.scores),
        cards_due_by_subject=from_json(row.due_by_subject),
        weak_topics_by_subject=from_json(row.weak_by_subject),
        cards_learned=row.learned,
        quizzes_taken=row.taken,
    )
