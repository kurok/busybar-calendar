from datetime import UTC, datetime, timedelta

import httpx
import pytest

from busybar_calendar import companion
from busybar_calendar.config import Config, ConfigError
from busybar_calendar.events import CalendarRef, Event

NOW = datetime(2030, 1, 2, 9, 0, tzinfo=UTC)
TOKEN = "only-for-local-tests-0123456789-abcd"
CALENDAR = CalendarRef("Private source", "Private calendar", 0)
EVENT = Event("private-uid", "Design sync", NOW, NOW + timedelta(minutes=12), CALENDAR)


@pytest.mark.parametrize(
    ("offset", "expected"),
    [
        (-6, {"state": "idle"}),
        (-2, {"state": "upcoming", "seconds": 120}),
        (0, {"state": "active", "seconds": 720}),
        (12, {"state": "idle"}),
    ],
)
def test_calendar_projects_only_the_current_display_state(offset, expected):
    result = companion.project(NOW + timedelta(minutes=offset), [EVENT], Config())
    assert result == expected


def test_title_is_opt_in_and_respects_hidden_names():
    result = companion.project(NOW, [EVENT], Config(), show_titles=True)
    assert result == {"state": "active", "seconds": 720, "title": "Design sync"}

    config = Config.model_validate({"defaults": {"reminder": {"show_name": False}}})
    assert companion.project(NOW, [EVENT], config, show_titles=True) == {
        "state": "active",
        "seconds": 720,
    }


async def test_calendar_feed_requires_the_header_and_signals_unavailable():
    snapshot = None
    with companion.open_server("127.0.0.1", 0, TOKEN, lambda: snapshot) as server:
        base = f"http://127.0.0.1:{server.server_port}"
        headers = {"X-Busy-Calendar-Token": TOKEN}
        async with httpx.AsyncClient(base_url=base, trust_env=False) as client:
            assert (await client.get("/v1/calendar")).status_code == 401
            assert (await client.get("/v1/calendar", params={"token": TOKEN})).status_code == 404
            assert (
                await client.get("/v1/calendar", headers={"X-Busy-Calendar-Token": "wrong"})
            ).status_code == 401
            assert (await client.get("/v1/calendar", headers=headers)).status_code == 503

            snapshot = {"state": "upcoming", "seconds": 120}
            response = await client.get("/v1/calendar", headers=headers)
            assert response.status_code == 200
            assert response.headers["cache-control"] == "no-store"
            assert response.json() == {"state": "upcoming", "seconds": 120}


@pytest.mark.parametrize(("host", "token"), [("0.0.0.0", TOKEN), ("127.0.0.1", "short")])
def test_companion_rejects_wildcard_bind_and_short_token(host, token):
    with pytest.raises(ConfigError), companion.open_server(host, 0, token, lambda: None):
        pytest.fail("Unrestricted listener or weak token accepted")
