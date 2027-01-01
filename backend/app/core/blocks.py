"""Students an admin has blocked. Checked wherever a student's own database session opens and
before any AI use, as part of a query that runs anyway, so it costs no extra trip."""

# The reason ('' if none was given) when the student is blocked, else null. Read through the whole
# row, so everything still works on a database that has no blocked_at column yet.
BLOCKED = (
    "(select coalesce(to_jsonb(b) ->> 'block_reason', '') from public.ai_credits b "
    "where b.user_id = cast(:uid as uuid) and to_jsonb(b) ->> 'blocked_at' is not null)"
)


class AccountBlocked(Exception):
    """Answered with 403 and the code "account_blocked" (see main.py)."""

    def __init__(self, reason: str = "") -> None:
        super().__init__("Your account is blocked.")
        self.reason = reason


def refuse_blocked(reason: str | None) -> None:
    if reason is not None:
        raise AccountBlocked(reason)
