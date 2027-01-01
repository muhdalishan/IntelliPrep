"""Subjects, Kanban tasks and Moodboard notes.

A subject's planner and board are shared by everyone who can access the subject: its owner and
the members of any group it's shared with. Personal data (flashcards, reminders) lives elsewhere.
"""

import json
from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text

from app.db.errors import db_errors
from app.db.session import UserDb

router = APIRouter(prefix="/workspace", tags=["workspace"])

TaskStatus = Literal["todo", "learning", "practiced", "mastered"]
TagColor = Literal["orange", "yellow", "green", "teal", "blue", "violet", "pink", "grey"]
# Read through the whole row, so tasks still load on a database that has no tags column yet.
TASK_COLUMNS = (
    "id, subject_id, title, status, created_by, "
    "coalesce(to_jsonb(subject_tasks) -> 'tags', '[]'::jsonb) as tags"
)


class ClassSlot(BaseModel):
    day: str = Field(max_length=12)
    time: str = Field(max_length=60)
    room: str = Field(default="", max_length=60)
    type: str = Field(default="Lecture", max_length=20)


class SubjectOut(BaseModel):
    id: UUID
    name: str
    instructor: str | None
    credits: int | None
    exam_date: date | None
    color: str | None
    schedule: list[ClassSlot]
    owned: bool
    shared_in: list[str]
    """Names of the groups this subject is shared with (that the caller belongs to)."""


def _require_non_blank(value: str, label: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{label} cannot be blank.")
    return stripped


class SubjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    instructor: str | None = Field(default=None, max_length=120)
    credits: int | None = Field(default=None, ge=1, le=6)
    exam_date: date | None = None
    color: str | None = Field(default=None, max_length=40)
    schedule: list[ClassSlot] = Field(default_factory=list, max_length=14)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        return _require_non_blank(value, "Subject name")


class TaskTag(BaseModel):
    name: str = Field(min_length=1, max_length=24)
    color: TagColor = "grey"

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        return _require_non_blank(value, "Tag name")


def _each_tag_once(tags: list[TaskTag]) -> list[TaskTag]:
    return list({tag.name.casefold(): tag for tag in tags}.values())


class Task(BaseModel):
    id: UUID
    subject_id: UUID
    title: str
    status: TaskStatus
    tags: list[TaskTag] = []
    created_by: UUID


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    status: TaskStatus = "todo"
    tags: list[TaskTag] = Field(default_factory=list, max_length=5)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        return _require_non_blank(value, "Task title")

    @field_validator("tags")
    @classmethod
    def _unique_tags(cls, value: list[TaskTag]) -> list[TaskTag]:
        return _each_tag_once(value)


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    status: TaskStatus | None = None
    tags: list[TaskTag] | None = Field(default=None, max_length=5)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str | None) -> str | None:
        return None if value is None else _require_non_blank(value, "Task title")

    @field_validator("tags")
    @classmethod
    def _unique_tags(cls, value: list[TaskTag] | None) -> list[TaskTag] | None:
        return None if value is None else _each_tag_once(value)


class Note(BaseModel):
    id: UUID
    subject_id: UUID
    content: str
    color: str
    x: int
    y: int
    width: int = 176
    height: int = 176
    created_by: UUID


class NoteIn(BaseModel):
    content: str = Field(max_length=2_000)
    color: str = Field(default="bg-yellow-200", max_length=40)
    x: int = Field(default=100, ge=0, le=5_000)
    y: int = Field(default=100, ge=0, le=5_000)
    width: int = Field(default=176, ge=120, le=480)
    height: int = Field(default=176, ge=120, le=480)


class NotePatch(BaseModel):
    content: str | None = Field(default=None, max_length=2_000)
    color: str | None = Field(default=None, max_length=40)
    x: int | None = Field(default=None, ge=0, le=5_000)
    y: int | None = Field(default=None, ge=0, le=5_000)
    width: int | None = Field(default=None, ge=120, le=480)
    height: int | None = Field(default=None, ge=120, le=480)


def _not_found(what: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{what} not found.")


# Subjects --------------------------------------------------------------------


@router.get("/subjects")
async def list_subjects(db: UserDb) -> list[SubjectOut]:
    rows = await db.execute(
        text(
            "select s.id, s.name, s.instructor, s.credits, s.exam_date, s.color, s.schedule, "
            "s.user_id = (select auth.uid()) as owned, "
            "coalesce(array(select g.name from group_subjects gs "
            "  join study_groups g on g.id = gs.group_id where gs.subject_id = s.id "
            "  order by g.name), '{}') as shared_in "
            "from subjects s order by s.exam_date nulls last, s.name"
        )
    )
    return [SubjectOut(**row) for row in rows.mappings()]


@router.post("/subjects", status_code=status.HTTP_201_CREATED)
async def create_subject(body: SubjectIn, db: UserDb) -> SubjectOut:
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        "insert into subjects (name, instructor, credits, exam_date, color, "
                        "schedule) values (:name, :instructor, :credits, :exam_date, :color, "
                        "cast(:schedule as jsonb)) "
                        "returning id, name, instructor, credits, exam_date, color, schedule"
                    ),
                    {
                        **body.model_dump(exclude={"schedule"}),
                        "schedule": json.dumps([slot.model_dump() for slot in body.schedule]),
                    },
                )
            )
            .mappings()
            .one()
        )
    return SubjectOut(**row, owned=True, shared_in=[])


class SubjectPatch(BaseModel):
    exam_date: date | None = None
    """Send null to clear it."""


@router.patch("/subjects/{subject_id}")
async def update_subject(subject_id: UUID, body: SubjectPatch, db: UserDb) -> dict[str, Any]:
    """Changes a subject you own (for now its exam date, e.g. when Ollie is told it)."""
    if "exam_date" not in body.model_fields_set:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nothing to change."
        )
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        "update subjects set exam_date = :exam_date where id = :id "
                        "and user_id = (select auth.uid()) returning id, exam_date"
                    ),
                    {"exam_date": body.exam_date, "id": subject_id},
                )
            )
            .mappings()
            .first()
        )
    if row is None:
        raise _not_found("Subject")
    exam = row["exam_date"]
    return {"id": str(row["id"]), "exam_date": exam.isoformat() if exam else None}


@router.delete("/subjects/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_subject(subject_id: UUID, db: UserDb) -> None:
    """Deletes a subject the caller owns, with everything saved under it (decks, quizzes,
    summaries, documents, past papers, planner). Row-level security stops anyone else."""
    deleted = (
        await db.execute(
            text(
                "delete from subjects where id = :id and user_id = (select auth.uid()) returning 1"
            ),
            {"id": subject_id},
        )
    ).first()
    if deleted is None:
        raise _not_found("Subject")


# Shared planner --------------------------------------------------------------


async def _need_tags(db: UserDb) -> None:
    """Says so plainly when the database hasn't been given its tags column yet."""
    found = await db.scalar(
        text(
            "select 1 from pg_attribute where attrelid = 'public.subject_tasks'::regclass "
            "and attname = 'tags' and not attisdropped"
        )
    )
    if not found:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Tags aren't set up yet. Save the task without tags for now.",
        )


@router.get("/subjects/{subject_id}/tasks")
async def list_tasks(subject_id: UUID, db: UserDb) -> list[Task]:
    rows = await db.execute(
        text(
            f"select {TASK_COLUMNS} from subject_tasks "  # noqa: S608
            "where subject_id = :sid order by position, created_at"
        ),
        {"sid": subject_id},
    )
    return [Task(**row) for row in rows.mappings()]


@router.post("/subjects/{subject_id}/tasks", status_code=status.HTTP_201_CREATED)
async def add_task(subject_id: UUID, body: TaskIn, db: UserDb) -> Task:
    values: dict[str, Any] = {"sid": subject_id, "title": body.title, "status": body.status}
    column, value = "", ""
    if body.tags:
        await _need_tags(db)
        column, value = ", tags", ", cast(:tags as jsonb)"
        values["tags"] = json.dumps([tag.model_dump() for tag in body.tags])
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        f"insert into subject_tasks (subject_id, title, status{column}) "  # noqa: S608
                        f"values (:sid, :title, :status{value}) returning {TASK_COLUMNS}"
                    ),
                    values,
                )
            )
            .mappings()
            .one()
        )
    return Task(**row)


@router.patch("/tasks/{task_id}")
async def update_task(task_id: UUID, body: TaskPatch, db: UserDb) -> Task:
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nothing to change."
        )
    if "tags" in changes:
        await _need_tags(db)
        changes["tags"] = json.dumps(changes["tags"])
    assignments = ", ".join(  # columns from the model
        f"{column} = cast(:tags as jsonb)" if column == "tags" else f"{column} = :{column}"
        for column in changes
    )
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        f"update subject_tasks set {assignments} where id = :id "  # noqa: S608
                        f"returning {TASK_COLUMNS}"
                    ),
                    {**changes, "id": task_id},
                )
            )
            .mappings()
            .first()
        )
    if row is None:
        raise _not_found("Task")
    return Task(**row)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: UUID, db: UserDb) -> None:
    deleted = (
        await db.execute(
            text("delete from subject_tasks where id = :id returning 1"), {"id": task_id}
        )
    ).first()
    if deleted is None:
        raise _not_found("Task")


# Shared board ----------------------------------------------------------------


@router.get("/subjects/{subject_id}/notes")
async def list_notes(subject_id: UUID, db: UserDb) -> list[Note]:
    rows = await db.execute(
        text(
            "select id, subject_id, content, color, x, y, width, height, created_by "
            "from board_notes "
            "where subject_id = :sid order by created_at"
        ),
        {"sid": subject_id},
    )
    return [Note(**row) for row in rows.mappings()]


@router.post("/subjects/{subject_id}/notes", status_code=status.HTTP_201_CREATED)
async def add_note(subject_id: UUID, body: NoteIn, db: UserDb) -> Note:
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        "insert into board_notes (subject_id, content, color, x, y, width, height) "
                        "values (:sid, :content, :color, :x, :y, :width, :height) "
                        "returning id, subject_id, content, color, x, y, width, height, created_by"
                    ),
                    {"sid": subject_id, **body.model_dump()},
                )
            )
            .mappings()
            .one()
        )
    return Note(**row)


@router.patch("/notes/{note_id}")
async def update_note(note_id: UUID, body: NotePatch, db: UserDb) -> Note:
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nothing to change."
        )
    assignments = ", ".join(f"{column} = :{column}" for column in changes)  # columns from the model
    with db_errors():
        row = (
            (
                await db.execute(
                    text(
                        f"update board_notes set {assignments} where id = :id "  # noqa: S608
                        "returning id, subject_id, content, color, x, y, width, height, created_by"
                    ),
                    {**changes, "id": note_id},
                )
            )
            .mappings()
            .first()
        )
    if row is None:
        raise _not_found("Note")
    return Note(**row)


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(note_id: UUID, db: UserDb) -> None:
    deleted = (
        await db.execute(
            text("delete from board_notes where id = :id returning 1"), {"id": note_id}
        )
    ).first()
    if deleted is None:
        raise _not_found("Note")


# Planner across all subjects ---------------------------------------------------


@router.get("/tasks")
async def all_tasks(db: UserDb) -> list[Task]:
    """Every task on every subject the student can open, for the all-subjects planner."""
    rows = await db.execute(
        text(
            f"select {TASK_COLUMNS} from subject_tasks "  # noqa: S608
            "order by subject_id, position, created_at"
        )
    )
    return [Task(**row) for row in rows.mappings()]


# Canvas boards -----------------------------------------------------------------
#
# A subject can have many boards (one per chapter, say), shared by everyone on the subject; each
# student also has their own boards for all subjects (subject_id null). A board is one JSON list
# of items (sticky notes, text, ink, shapes, framed pictures), drawn in list order. The app sends
# the whole list with the version it started from; if someone saved in between, nothing is
# overwritten and the newer board comes back so the app can merge and retry.

MAX_CANVAS_BYTES = 8_000_000  # pictures are shrunk in the browser before they're added
MAX_BOARDS = 50
PREVIEW_ITEMS = 150
CanvasKind = Literal["sticky", "text", "image", "stroke", "shape"]

# Old board notes (and ones Ollie adds) become sticky notes on the subject's first board.
NOTE_HEX = {
    "bg-yellow-200": "#fef08a",
    "bg-orange-200": "#fed7aa",
    "bg-pink-200": "#fbcfe8",
    "bg-violet-200": "#ddd6fe",
    "bg-blue-200": "#bfdbfe",
    "bg-green-200": "#bbf7d0",
    "bg-stone-100": "#f5f5f4",
}


class CanvasItem(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(min_length=1, max_length=64)
    type: CanvasKind


class BoardSummary(BaseModel):
    id: UUID
    subject_id: UUID | None
    title: str
    item_count: int
    updated_at: datetime
    preview: list[dict[str, Any]]
    """The board's items without picture data, for a small sketch of it on the boards page."""
    mine: bool
    """Made by this student (they can delete it)."""


class Canvas(BaseModel):
    id: UUID
    subject_id: UUID | None
    title: str
    items: list[dict[str, Any]]
    version: int
    updated_at: datetime | None = None


class BoardIn(BaseModel):
    subject_id: UUID | None = None
    title: str = Field(min_length=1, max_length=80)


class BoardPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=80)
    position: int | None = Field(default=None, ge=0, le=10_000)


class CanvasSave(BaseModel):
    items: list[CanvasItem] = Field(max_length=4_000)
    base_version: int = Field(ge=0)


class CanvasSaved(BaseModel):
    saved: bool
    """False when someone else saved first; `canvas` is then their newer board."""
    canvas: Canvas


class CanvasVersion(BaseModel):
    version: int
    waiting_notes: int
    """Notes added the old way (e.g. by Ollie) that the next full load turns into stickies."""


def _scope(subject_id: UUID | None) -> str:
    return (
        "subject_id = :sid"
        if subject_id is not None
        else "subject_id is null and owner_id = (select auth.uid())"
    )


def _preview(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Items light enough to sketch a board: pictures lose their data, long ink is thinned."""
    light = []
    for item in items[-PREVIEW_ITEMS:]:
        if item.get("type") == "image":
            item = {**item, "src": ""}
        elif item.get("type") == "stroke" and len(item.get("points", [])) > 90:
            points = item["points"]
            step = max(1, len(points) // 90) * 3
            item = {
                **item,
                "points": [v for i in range(0, len(points) - 2, step) for v in points[i : i + 3]],
            }
        elif item.get("type") in ("sticky", "text"):
            item = {**item, "text": str(item.get("text", ""))[:200]}
        light.append(item)
    return light


async def _check_subject(db: UserDb, subject_id: UUID | None) -> None:
    if subject_id is None:
        return
    visible = (
        await db.execute(text("select 1 from subjects where id = :sid"), {"sid": subject_id})
    ).first()
    if visible is None:
        raise _not_found("Subject")


async def _first_board_id(db: UserDb, subject_id: UUID) -> UUID | None:
    return (
        await db.execute(
            text(
                "select id from canvases where subject_id = :sid "
                "order by position, created_at limit 1"
            ),
            {"sid": subject_id},
        )
    ).scalar()


async def _fold_notes(db: UserDb, board_id: UUID, subject_id: UUID) -> None:
    """Turns the subject's old-style notes into sticky notes on its first board."""
    notes = (
        (
            await db.execute(
                text(
                    "delete from board_notes where subject_id = :sid "
                    "returning id, content, color, x, y, width, height"
                ),
                {"sid": subject_id},
            )
        )
        .mappings()
        .all()
    )
    if not notes:
        return
    stickies = [
        {
            "id": str(n["id"]),
            "type": "sticky",
            "x": n["x"],
            "y": n["y"],
            "w": n["width"],
            "h": n["height"],
            "text": n["content"],
            "color": NOTE_HEX.get(n["color"], "#fef08a"),
        }
        for n in notes
    ]
    await db.execute(
        text(
            "update canvases set items = items || cast(:new as jsonb), "
            "version = version + 1, updated_by = (select auth.uid()) where id = :id"
        ),
        {"id": board_id, "new": json.dumps(stickies)},
    )


async def _board(db: UserDb, board_id: UUID) -> Canvas:
    row = (
        (
            await db.execute(
                text(
                    "select id, subject_id, title, items, version, updated_at from canvases "
                    "where id = :id"
                ),
                {"id": board_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise _not_found("Board")
    return Canvas(**row)


@router.get("/boards")
async def list_boards(db: UserDb, subject_id: UUID | None = None) -> list[BoardSummary]:
    """A subject's boards, or (with no subject) the student's own boards. Never empty: a first
    board is made when there is none."""
    await _check_subject(db, subject_id)
    with db_errors():
        exists = (
            await db.execute(
                text(f"select 1 from canvases where {_scope(subject_id)} limit 1"),  # noqa: S608
                {"sid": subject_id},
            )
        ).first()
        if exists is None:
            await db.execute(
                text("insert into canvases (subject_id, title) values (:sid, :title)"),
                {"sid": subject_id, "title": "Board" if subject_id else "My board"},
            )
        if subject_id is not None:
            first = await _first_board_id(db, subject_id)
            if first is not None:
                await _fold_notes(db, first, subject_id)
        rows = (
            (
                await db.execute(
                    text(
                        "select id, subject_id, title, items, updated_at, "  # noqa: S608
                        "owner_id = (select auth.uid()) as mine from canvases "
                        f"where {_scope(subject_id)} order by position, created_at"
                    ),
                    {"sid": subject_id},
                )
            )
            .mappings()
            .all()
        )
    return [
        BoardSummary(
            id=r["id"],
            subject_id=r["subject_id"],
            title=r["title"],
            item_count=len(r["items"]),
            updated_at=r["updated_at"],
            preview=_preview(r["items"]),
            mine=r["mine"],
        )
        for r in rows
    ]


@router.post("/boards", status_code=status.HTTP_201_CREATED)
async def create_board(body: BoardIn, db: UserDb) -> Canvas:
    await _check_subject(db, body.subject_id)
    params = {"sid": body.subject_id}
    count = (
        await db.execute(
            text(f"select count(*) from canvases where {_scope(body.subject_id)}"),  # noqa: S608
            params,
        )
    ).scalar_one()
    if count >= MAX_BOARDS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"You can have up to {MAX_BOARDS} boards here. Delete one to add another.",
        )
    with db_errors():
        board_id = (
            await db.execute(
                text(
                    "insert into canvases (subject_id, title, position) "
                    "values (:sid, :title, :position) returning id"
                ),
                {"sid": body.subject_id, "title": body.title.strip(), "position": count},
            )
        ).scalar_one()
    return await _board(db, board_id)


@router.patch("/boards/{board_id}")
async def update_board(board_id: UUID, body: BoardPatch, db: UserDb) -> Canvas:
    changes = body.model_dump(exclude_none=True)
    if "title" in changes:
        changes["title"] = changes["title"].strip()
    if not changes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nothing to change."
        )
    assignments = ", ".join(f"{column} = :{column}" for column in changes)  # columns from the model
    with db_errors():
        updated = (
            await db.execute(
                text(f"update canvases set {assignments} where id = :id returning id"),  # noqa: S608
                {**changes, "id": board_id},
            )
        ).first()
    if updated is None:
        raise _not_found("Board")
    return await _board(db, board_id)


@router.delete("/boards/{board_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_board(board_id: UUID, db: UserDb) -> None:
    board = await _board(db, board_id)  # 404 when it can't be seen
    others = (
        await db.execute(
            text(f"select count(*) from canvases where {_scope(board.subject_id)} and id <> :id"),  # noqa: S608
            {"sid": board.subject_id, "id": board_id},
        )
    ).scalar_one()
    if others == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This is the only board. Add another before deleting it.",
        )
    deleted = (
        await db.execute(text("delete from canvases where id = :id returning 1"), {"id": board_id})
    ).first()
    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only whoever made this board, or the subject's owner, can delete it.",
        )


@router.get("/boards/{board_id}/version")
async def board_version(board_id: UUID, db: UserDb) -> CanvasVersion:
    """A cheap check the app polls, so it only downloads the board when something changed."""
    row = (
        (
            await db.execute(
                text("select subject_id, version from canvases where id = :id"), {"id": board_id}
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise _not_found("Board")
    waiting = 0
    if row["subject_id"] is not None and await _first_board_id(db, row["subject_id"]) == board_id:
        waiting = (
            await db.execute(
                text("select count(*) from board_notes where subject_id = :sid"),
                {"sid": row["subject_id"]},
            )
        ).scalar_one()
    return CanvasVersion(version=row["version"], waiting_notes=waiting)


@router.get("/boards/{board_id}")
async def get_board(board_id: UUID, db: UserDb) -> Canvas:
    board = await _board(db, board_id)
    if board.subject_id is not None and await _first_board_id(db, board.subject_id) == board_id:
        with db_errors():
            await _fold_notes(db, board_id, board.subject_id)
        board = await _board(db, board_id)
    return board


@router.put("/boards/{board_id}")
async def save_board(board_id: UUID, body: CanvasSave, db: UserDb) -> CanvasSaved:
    items = [item.model_dump() for item in body.items]
    encoded = json.dumps(items)
    if len(encoded) > MAX_CANVAS_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="This board is too full to save. Remove a few pictures and try again.",
        )
    with db_errors():
        row = (
            await db.execute(
                text(
                    "update canvases set items = cast(:items as jsonb), "
                    "version = version + 1, updated_by = (select auth.uid()) "
                    "where id = :id and version = :base returning id"
                ),
                {"id": board_id, "items": encoded, "base": body.base_version},
            )
        ).first()
    current = await _board(db, board_id)  # 404 when it can't be seen
    return CanvasSaved(saved=row is not None, canvas=current)
