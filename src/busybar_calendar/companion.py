"""Opt-in, read-only calendar display feed for the native BUSY Bar app."""

from __future__ import annotations

import asyncio
import contextlib
import json
import re
import secrets
from collections.abc import Callable, Iterable, Iterator
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
from math import ceil
from threading import Thread

from anyascii import anyascii

from . import connect, schedule
from .config import Config, ConfigError
from .events import Event
from .runner import Runner

FEED_PATH = "/v1/calendar"
TOKEN_ENV = "BUSYBAR_CALENDAR_COMPANION_TOKEN"
TOKEN_HEADER = "X-Busy-Calendar-Token"
DEFAULT_PORT = 8765
LAN_NETWORKS = tuple(
    IPv4Network(network)
    for network in ("10.0.0.0/8", "127.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
)
Reading = dict[str, str | int]


def project(
    now: datetime, events: Iterable[Event], config: Config, *, show_titles: bool = False
) -> Reading:
    def settings_for(event: Event):
        ref = event.calendar
        return config.settings_for(ref.source, ref.name, ref.id, event.title)

    screen = schedule.choose(now, events, settings_for)
    if screen is None:
        return {"state": "idle"}
    reading: Reading = {
        "state": "upcoming" if screen.kind == "reminder" else "active",
        "seconds": ceil((screen.until - now).total_seconds()),
    }
    if (
        show_titles
        and screen.reminder.show_name
        and (screen.kind == "reminder" or screen.status.show == "name")
    ):
        title = " ".join(anyascii(screen.event.title).split())
        if title:
            reading["title"] = title[:40]
    return reading


def _check_options(host: str, token: str) -> None:
    try:
        address = IPv4Address(host)
    except ValueError:
        address = None
    if address is None or not any(address in network for network in LAN_NETWORKS):
        raise ConfigError("use --listen with a private LAN or loopback IPv4 address")
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
        raise ConfigError(f"set {TOKEN_ENV} to a separate random token (see README)")


@contextlib.contextmanager
def open_server(
    host: str, port: int, token: str, state: Callable[[], Reading | None]
) -> Iterator[ThreadingHTTPServer]:
    _check_options(host, token)

    class FeedHandler(BaseHTTPRequestHandler):
        timeout = 3

        def log_message(self, _format: str, *args: object) -> None:
            # Avoid logging any request data, including credential-bearing URLs.
            pass

        def do_GET(self) -> None:
            status = 200
            reading = None
            tokens = self.headers.get_all(TOKEN_HEADER, [])
            if self.path != FEED_PATH:
                status = 404
            elif len(tokens) != 1 or not secrets.compare_digest(
                tokens[0].encode("utf-8"), token.encode("ascii")
            ):
                status = 401
            else:
                reading = state()
                if reading is None:
                    status = 503
            body = json.dumps(reading or {}, separators=(",", ":")).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            with contextlib.suppress(ConnectionError):
                self.wfile.write(body)

    with ThreadingHTTPServer((host, port), FeedHandler) as server:
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


async def serve(
    config: Config, host: str, port: int, token: str, *, show_titles: bool = False
) -> int:
    _check_options(host, token)
    if not config.sources:
        raise ConfigError("configure at least one calendar source before starting the companion")
    stop = connect.stop_on_signals()
    items = connect.make_sources(config)
    runner = Runner(config, bar=None, sources=items)
    events: tuple[Event, ...] | None = None

    def state() -> Reading | None:
        snapshot = events
        if snapshot is None:
            return None
        return project(datetime.now(UTC), snapshot, config, show_titles=show_titles)

    try:
        with open_server(host, port, token, state) as server:
            print(
                f"Calendar companion at http://{host}:{server.server_port}{FEED_PATH}", flush=True
            )
            while not stop.is_set():
                refreshed = await runner.refresh(datetime.now(UTC), report_errors=False)
                events = tuple(runner.events) if refreshed else None
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(stop.wait(), config.sync.poll_minutes * 60)
    finally:
        await connect.close_all(items)
    return 0
