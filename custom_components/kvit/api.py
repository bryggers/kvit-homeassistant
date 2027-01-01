"""Read the household summary from Kvit."""

import asyncio
from dataclasses import dataclass
from datetime import date, datetime, timedelta
import re
from typing import Any
from uuid import UUID

from aiohttp import ClientError, ClientSession
from yarl import URL

from homeassistant.util import dt as dt_util

MAX_SYNC_AGE = timedelta(minutes=5)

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
    bill_deadlines: dict[date, int] | None
    reply_deadlines: dict[date, int] | None
    synced_at: datetime | None

    @property
    def open_tasks(self) -> int:
        """Count all shared tasks, including those without a date."""
        return self.bills + self.replies

    @property
    def overdue(self) -> int:
        """Count deadlines before Kvit's local day."""
        return sum(n for day, n in self.deadlines.items() if day < self.today)

    @property
    def today_count(self) -> int:
        """Count tasks due on the server's local day."""
        return self.deadlines.get(self.today, 0)

    @property
    def tomorrow(self) -> int:
        """Calculate tomorrow by calendar day, including daylight-saving changes."""
        return self.deadlines.get(self.today + timedelta(days=1), 0)

    @property
    def week(self) -> int:
        """Include today and the next six calendar days."""
        return sum(n for day, n in self.deadlines.items() if 0 <= (day - self.today).days < 7)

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


def _deadlines(data: dict[str, int]) -> dict[date, int]:
    return {_day(day): _number(n, 1) for day, n in data.items()}


def _split(
    data: dict[str, Any], combined: dict[date, int], bills: int, replies: int
) -> tuple[dict[date, int] | None, dict[date, int] | None]:
    if "rechnungsfristen" not in data and "antwortfristen" not in data:
        return None, None
    payments = _deadlines(data["rechnungsfristen"])
    responses = _deadlines(data["antwortfristen"])
    if (
        sum(payments.values()) > bills
        or sum(responses.values()) > replies
        or payments.keys() | responses.keys() != combined.keys()
        or any(payments.get(d, 0) + responses.get(d, 0) != n for d, n in combined.items())
    ):
        raise InvalidResponseError
    return payments, responses


def parse_summary(data: dict[str, Any]) -> Summary:
    """Reject malformed or inconsistent data instead of reporting zero."""
    try:
        if data["app"] != "kvit" or str(UUID(data["instanz_id"])) != data["instanz_id"]:
            raise InvalidResponseError
        bills, replies = _number(data["rechnungen"]), _number(data["antworten"])
        today = _day(data["heute"])
        deadlines = _deadlines(data["fristen"])
        # An all-day event needs an exclusive end date on the following day.
        if today == date.max or date.max in deadlines or sum(deadlines.values()) > bills + replies:
            raise InvalidResponseError
        payments, responses = _split(data, deadlines, bills, replies)
        synced_at = None
        if "abgleich_am" in data:
            synced_at = datetime.fromisoformat(data["abgleich_am"])
            if synced_at.tzinfo is None:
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
            data["instanz_id"],
            today,
            bills,
            replies,
            deadlines,
            totals,
            missing,
            payments,
            responses,
            synced_at,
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
            data = parse_summary(await response.json())
            if data.synced_at:
                age = dt_util.utcnow() - data.synced_at
                # Allow small differences between the clocks on the two servers.
                if not -timedelta(seconds=30) <= age < MAX_SYNC_AGE:
                    raise NoDataError
            return data
    except (ClientError, TimeoutError, ValueError) as err:
        raise KvitError from err
