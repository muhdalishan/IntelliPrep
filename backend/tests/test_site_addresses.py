"""The website's address is typed by hand into the host's settings, so small slips must not matter."""

import pytest

from app.core.config import Settings

SITE = "https://intelliprep.example"


@pytest.mark.parametrize(
    "typed",
    [f'["{SITE}"]', f'["{SITE}/"]', SITE, f"{SITE}/", f"[{SITE}]", f"['{SITE}']", f" “{SITE}” "],
)
def test_one_site_however_it_is_typed(monkeypatch: pytest.MonkeyPatch, typed: str) -> None:
    monkeypatch.setenv("CORS_ORIGINS", typed)
    assert Settings(_env_file=None).cors_origins == [SITE]


@pytest.mark.parametrize(
    "typed", [f'["{SITE}", "https://b.example"]', f"{SITE}, https://b.example/"]
)
def test_several_sites(monkeypatch: pytest.MonkeyPatch, typed: str) -> None:
    monkeypatch.setenv("CORS_ORIGINS", typed)
    assert Settings(_env_file=None).cors_origins == [SITE, "https://b.example"]
