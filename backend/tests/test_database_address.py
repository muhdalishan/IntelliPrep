"""The local and test databases are reached by swapping only the database name in the address."""

from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.db.local_dev import with_database
from app.db.session import address_for


def test_socket_address_keeps_its_folder() -> None:
    # Linux and macOS (CI): pgserver gives a Unix socket folder in the query string.
    base = "postgresql://postgres:@/postgres?host=/tmp/pytest-of-runner/pytest-0/pg0"
    assert with_database(base, "intelliprep") == (
        "postgresql://postgres:@/intelliprep?host=/tmp/pytest-of-runner/pytest-0/pg0"
    )


def test_tcp_address_changes_only_the_name() -> None:
    # Windows: pgserver listens on a local port.
    base = "postgresql://postgres:@127.0.0.1:58671/postgres"
    assert (
        with_database(base, "intelliprep") == "postgresql://postgres:@127.0.0.1:58671/intelliprep"
    )


def test_supabase_address_works_as_pasted() -> None:
    pasted = "postgresql://postgres.abc:p@ss!w@rd@aws-1.pooler.supabase.com:5432/postgres"
    url = make_url(Settings(database_url=pasted).database_url)
    assert url.drivername == "postgresql+asyncpg"
    assert (url.username, url.password) == ("postgres.abc", "p@ss!w@rd")
    assert (url.host, url.port) == ("aws-1.pooler.supabase.com", 5432)


def test_an_address_that_already_works_is_left_alone() -> None:
    ready = "postgresql+asyncpg://postgres.abc:p%40ss@aws-1.pooler.supabase.com:5432/postgres"
    assert Settings(database_url=ready).database_url == ready
    assert Settings(database_url="local").database_url == "local"


def test_vercel_uses_the_pooler_made_for_many_copies() -> None:
    pasted = "postgresql+asyncpg://postgres.abc:pw@aws-1.pooler.supabase.com:5432/postgres"
    assert address_for(pasted, vercel=True) == pasted.replace(":5432", ":6543")
    assert address_for(pasted, vercel=False) == pasted
    elsewhere = "postgresql+asyncpg://me:pw@db.example.com:5432/postgres"
    assert address_for(elsewhere, vercel=True) == elsewhere
