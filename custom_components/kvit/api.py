"""Read the household summary from Kvit."""

import asyncio
from dataclasses import dataclass
from datetime import date
import re
from typing import Any
from uuid import UUID

from aiohttp import ClientError, ClientSession
from yarl import URL

KEY_PATTERN = re.compile(r"kvit_ha_[a-zA-Z0-9_-]{43}")


class KvitError(Exception):
    """The server is unreachable or did not return a Kvit summary."""


class InvalidKeyError(KvitError):
    """The server rejected the read-only key."""


class NoDataError(KvitError):
    """Kvit is waiting for a fresh sync with Paperless."""


class InvalidResponseError(KvitError):
    """The endpoint does not speak the expected API."""


def base_url(value: str) -> str | None:
    """Accept an origin only, without credentials, queries or redirects."""
    try:
        url = URL(value.strip())
        if (
            url.scheme not in ("http", "https")
            # The origin also appears in a Markdown link.
            or not url.host
            or not re.fullmatch(r"[a-zA-Z0-9_.:-]+", url.raw_host or "")
            or not url.port
            or url.user is not None
            or url.password is not None
            or url.path != "/"
            or url.query_string
            or url.fragment
            or any(c.isspace() or c == "\\" for c in value.strip())
        ):
            return None
        return str(url.origin())
    except ValueError, UnicodeError:
        return None


@dataclass(frozen=True, slots=True)
class Summary:
    """Only totals and dates. Monetary values are integer hundredths."""

    instance_id: str
    today: date
    bills: int
    replies: int
    deadlines: dict[date, int]
    totals: dict[str, int] | None
    missing: int | None

    @property
    def next_due(self) -> date | None:
        """Return the next date including today, excluding overdue items."""
        return min((d for d in self.deadlines if d >= self.today), default=None)


def _number(value: object, minimum: int = 0) -> int:
    if type(value) is not int or value < minimum or value > 2**53 - 1:
        raise InvalidResponseError
    return value


def _day(value: str) -> date:
    day = date.fromisoformat(value)
    if day.isoformat() != value:
        raise InvalidResponseError
    return day


def parse_summary(data: dict[str, Any]) -> Summary:
    """Reject malformed or inconsistent data instead of reporting zero."""
    try:
        if data["app"] != "kvit" or str(UUID(data["instanz_id"])) != data["instanz_id"]:
            raise InvalidResponseError
        bills, replies = _number(data["rechnungen"]), _number(data["antworten"])
        deadlines = {_day(day): _number(n, 1) for day, n in data["fristen"].items()}
        # An all-day event needs an exclusive end date on the following day.
        if date.max in deadlines or sum(deadlines.values()) > bills + replies:
            raise InvalidResponseError
        totals = missing = None
        if "betraege" in data:
            amounts = data["betraege"]
            missing = _number(amounts["ohne_betrag"])
            totals = {}
            for currency, cents in amounts["summen"].items():
                if not re.fullmatch("[A-Z]{3}", currency):
                    raise InvalidResponseError
                totals[currency] = _number(cents, -(2**53 - 1))
            if missing + len(totals) > bills or (not totals and missing != bills):
                raise InvalidResponseError
        return Summary(
            data["instanz_id"], _day(data["heute"]), bills, replies, deadlines, totals, missing
        )
    except (ValueError, TypeError, KeyError, AttributeError) as err:
        raise InvalidResponseError from err


async def async_summary(session: ClientSession, url: str, key: str) -> Summary:
    """Send the key only to the configured endpoint, never to a redirect."""
    try:
        async with (
            asyncio.timeout(10),
            session.get(
                f"{url}/api/v1/homeassistant",
                headers={"Authorization": f"Bearer {key}"},
                allow_redirects=False,
            ) as response,
        ):
            if response.status in (401, 403):
                raise InvalidKeyError
            if response.status == 503:
                raise NoDataError
            if response.status != 200 or response.content_type != "application/json":
                raise InvalidResponseError
            return parse_summary(await response.json())
    except (ClientError, TimeoutError, ValueError) as err:
        raise KvitError from err
