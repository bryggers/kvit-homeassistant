"""Exercise the config flow and real Home Assistant platforms over HTTP."""

from collections.abc import AsyncIterator
from datetime import date, datetime
from typing import Any

from aiohttp import web
from aiohttp.test_utils import TestServer
import pytest

from custom_components.kvit.api import InvalidResponseError, base_url, parse_summary
from custom_components.kvit.const import DOMAIN
from custom_components.kvit.coordinator import KvitConfigEntry
from homeassistant import config_entries
from homeassistant.components.calendar import DOMAIN as CALENDAR
from homeassistant.const import CONF_API_KEY, CONF_URL, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

KEY = "kvit_ha_" + "a" * 43
INSTANCE = "99999999-2222-4444-8111-111111111111"
SUMMARY: dict[str, Any] = {
    "app": "kvit",
    "instanz_id": INSTANCE,
    "heute": "2027-03-28",
    "rechnungen": 3,
    "antworten": 2,
    "fristen": {"2027-03-30": 1, "2027-03-27": 1, "2027-03-28": 2},
}


class Server:
    url: str
    status = 200
    key = KEY
    redirected = False

    def __init__(self) -> None:
        self.summary = dict(SUMMARY)

    @property
    def fields(self) -> dict[str, str]:
        return {CONF_URL: self.url, CONF_API_KEY: self.key}

    async def get(self, request: web.Request) -> web.Response:
        if request.headers.get("Authorization") != "Bearer " + self.key:
            return web.Response(status=401)
        if self.status == 204:
            return web.Response(text="not json", content_type="application/json")
        if self.status == 302:
            raise web.HTTPFound("/other")
        return web.json_response(self.summary, status=self.status)

    async def other(self, request: web.Request) -> web.Response:
        self.redirected = True
        return web.json_response(self.summary)


@pytest.fixture
async def server(socket_enabled: None) -> AsyncIterator[Server]:
    kvit = Server()
    app = web.Application()
    app.router.add_get("/api/v1/homeassistant", kvit.get)
    app.router.add_get("/other", kvit.other)
    async with TestServer(app) as http:
        kvit.url = str(http.make_url("")).rstrip("/")
        yield kvit


async def setup(hass: HomeAssistant, server: Server) -> KvitConfigEntry:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["step_id"] == "user"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], server.fields)
    assert result["type"] is FlowResultType.CREATE_ENTRY, result
    entry: KvitConfigEntry = result["result"]
    await hass.async_block_till_done()
    assert entry.state is config_entries.ConfigEntryState.LOADED
    return entry


def entity_id(hass: HomeAssistant, key: str, domain: str = "sensor") -> str:
    name = er.async_get(hass).async_get_entity_id(domain, DOMAIN, f"{INSTANCE}_{key}")
    assert name
    return name


def state(hass: HomeAssistant, key: str) -> str:
    value = hass.states.get(entity_id(hass, key))
    assert value
    return value.state


async def refresh(hass: HomeAssistant, entry: KvitConfigEntry) -> None:
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()


async def test_setup_deadlines_and_removal(hass: HomeAssistant, server: Server) -> None:
    entry = await setup(hass, server)
    assert entry.unique_id == INSTANCE
    assert [
        state(hass, key) for key in ("bills", "replies", "overdue", "due_today", "next_due")
    ] == ["3", "2", "1", "2", "2027-03-28"]
    assert len(er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)) == 6
    duplicate = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}, data=server.fields
    )
    assert duplicate["reason"] == "already_configured"
    server.summary["heute"] = "2027-03-29"
    await refresh(hass, entry)
    assert state(hass, "overdue") == "3"
    assert state(hass, "next_due") == "2027-03-30"
    server.summary.update(rechnungen=0, antworten=0, fristen={})
    await refresh(hass, entry)
    assert state(hass, "next_due") == STATE_UNKNOWN
    assert state(hass, "bills") == "0"
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert state(hass, "bills") == STATE_UNAVAILABLE
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert not hass.states.async_entity_ids("sensor")


async def test_opt_in_and_withdrawal(hass: HomeAssistant, server: Server) -> None:
    entry = await setup(hass, server)
    server.summary["betraege"] = {"summen": {"EUR": 29, "CHF": 73}, "ohne_betrag": 1}
    await refresh(hass, entry)
    assert state(hass, "total_EUR") == "0.29"
    assert state(hass, "total_CHF") == "0.73"
    assert state(hass, "missing") == "1"
    server.summary["betraege"] = {"summen": {"EUR": 1212}, "ohne_betrag": 0}
    await refresh(hass, entry)
    assert state(hass, "total_CHF") == "0"
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert state(hass, "total_CHF") == "0"
    assert state(hass, "total_EUR") == "12.12"
    del server.summary["betraege"]
    await refresh(hass, entry)
    for key in ("total_EUR", "total_CHF", "missing"):
        assert state(hass, key) == STATE_UNAVAILABLE
    assert state(hass, "bills") == "3"


async def test_calendar_boundaries_and_outage(hass: HomeAssistant, server: Server) -> None:
    await hass.config.async_set_time_zone("Europe/Berlin")
    entry = await setup(hass, server)
    calendar = hass.data[CALENDAR].get_entity(entity_id(hass, "deadlines", CALENDAR))
    assert calendar is not None
    tz = dt_util.get_default_time_zone()
    start, end = datetime(2027, 3, 27, 12, tzinfo=tz), datetime(2027, 3, 30, tzinfo=tz)
    events = await calendar.async_get_events(hass, start, end)
    assert [(e.start, e.end, e.summary) for e in events] == [
        (date(2027, 3, 27), date(2027, 3, 28), "1 deadline"),
        (date(2027, 3, 28), date(2027, 3, 29), "2 deadlines"),
    ]
    assert len(await calendar.async_get_events(hass, start, end.replace(hour=1))) == 3
    assert not await calendar.async_get_events(hass, start, start)
    server.status = 503
    await refresh(hass, entry)
    assert state(hass, "bills") == STATE_UNAVAILABLE
    with pytest.raises(HomeAssistantError):
        await calendar.async_get_events(hass, start, end)
    server.status = 200
    await refresh(hass, entry)
    assert state(hass, "bills") == "3"


async def test_revoked_key_and_reauth(hass: HomeAssistant, server: Server) -> None:
    entry = await setup(hass, server)
    server.key = "kvit_ha_" + "b" * 43
    await refresh(hass, entry)
    (flow,) = hass.config_entries.flow.async_progress_by_handler(DOMAIN)
    assert flow["step_id"] == "reauth_confirm"
    result = await hass.config_entries.flow.async_configure(
        flow["flow_id"], {CONF_API_KEY: server.key}
    )
    assert result["reason"] == "reauth_successful"
    await hass.async_block_till_done()
    assert entry.data[CONF_API_KEY] == server.key
    assert state(hass, "bills") == "3"


async def test_reconfigure_wrong_server(hass: HomeAssistant, server: Server) -> None:
    entry = await setup(hass, server)
    server.summary["instanz_id"] = "11111111-2222-4444-8111-111111111112"
    await refresh(hass, entry)
    assert state(hass, "bills") == STATE_UNAVAILABLE
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_RECONFIGURE, "entry_id": entry.entry_id}
    )
    result = await hass.config_entries.flow.async_configure(result["flow_id"], server.fields)
    assert result["reason"] == "wrong_instance"


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (302, "invalid_response"),
        (401, "invalid_auth"),
        (503, "waiting"),
        (404, "invalid_response"),
        (204, "cannot_connect"),
    ],
)
async def test_setup_errors(hass: HomeAssistant, server: Server, status: int, error: str) -> None:
    server.status = status
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}, data=server.fields
    )
    assert result["errors"] == {"base": error}
    assert not server.redirected


@pytest.mark.parametrize(
    "value",
    [
        "http://name:secret@kvit.local",
        "https://example.org/a",
        "https://example.org?token=a",
        "ftp://kvit",
        "https://kvit:99999",
        "http://k vit.local",
    ],
)
def test_bad_address(value: str) -> None:
    assert base_url(value) is None


@pytest.mark.parametrize(
    "changes",
    [
        {"app": "other"},
        {"instanz_id": "other"},
        {"heute": "2027-02-29"},
        {"heute": "20270328"},
        {"fristen": {"9999-12-31": 1}},
        {"fristen": {"2027-03-30": 6}},
        {"fristen": {"2027-03-30": True}},
        {"rechnungen": -1},
        {"antworten": "0"},
        {"fristen": None},
        {"betraege": {"summen": {"EUR": 1.5}, "ohne_betrag": 0}},
        {"betraege": {"summen": {"USD": 100}, "ohne_betrag": 3}},
        {"betraege": {"summen": {"eur": 7}, "ohne_betrag": 0}},
        {"betraege": None},
    ],
)
def test_bad_payload(changes: dict[str, Any]) -> None:
    with pytest.raises(InvalidResponseError):
        parse_summary(SUMMARY | changes)


async def test_invalid_input_and_correction(hass: HomeAssistant, server: Server) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    for key, value, reason in [
        (CONF_URL, server.url + "/offen", "invalid_url"),
        (CONF_API_KEY, "paperless", "invalid_auth"),
    ]:
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], server.fields | {key: value}
        )
        assert result["errors"] == {key: reason}
    result = await hass.config_entries.flow.async_configure(result["flow_id"], server.fields)
    assert result["type"] is FlowResultType.CREATE_ENTRY


async def test_reconfigure_and_calendar_in_german(hass: HomeAssistant, server: Server) -> None:
    await hass.config.async_update(language="de")
    entry = await setup(hass, server)
    calendar = hass.data[CALENDAR].get_entity(entity_id(hass, "deadlines", CALENDAR))
    assert calendar is not None
    assert calendar.event is not None
    assert calendar.event.summary == "2 Fristen"
    server.key = "kvit_ha_" + "b" * 43
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_RECONFIGURE, "entry_id": entry.entry_id}
    )
    result = await hass.config_entries.flow.async_configure(result["flow_id"], server.fields)
    assert result["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    assert state(hass, "bills") == "3"
