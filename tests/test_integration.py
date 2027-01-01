"""Exercise the config flow and real Home Assistant platforms over HTTP."""

from collections.abc import AsyncIterator
from datetime import date, datetime, timedelta
from typing import Any

from aiohttp import web
from aiohttp.test_utils import TestServer
import pytest
from pytest_homeassistant.common import async_fire_time_changed
from pytest_homeassistant.test_util.aiohttp import AiohttpClientMocker

from custom_components.kvit.api import InvalidResponseError, base_url, parse_summary
from custom_components.kvit.const import DOMAIN
from custom_components.kvit.coordinator import KvitConfigEntry
from custom_components.kvit.diagnostics import async_get_config_entry_diagnostics
from homeassistant import config_entries
from homeassistant.components import conversation
from homeassistant.components.calendar import DOMAIN as CALENDAR
from homeassistant.const import CONF_API_KEY, CONF_URL, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Context, HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er, intent
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

KEY = "kvit_ha_" + "a" * 43
DEVICE_CODE = "ab" * 32
START = {"device_code": DEVICE_CODE, "user_code": "012345", "expires_in": 300}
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
        self.posts: list[dict[str, Any]] = []
        self.pair_status = 200
        self.pair_response: object = START

    async def pair(self, request: web.Request) -> web.Response:
        assert "Authorization" not in request.headers
        self.posts.append(await request.json())
        if self.pair_status == 307:
            raise web.HTTPTemporaryRedirect("/other")
        if self.pair_status == 204:
            return web.Response(text="not json")
        return web.json_response(self.pair_response, status=self.pair_status)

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
    app.router.add_post("/api/v1/home-assistant", kvit.pair)
    app.router.add_route("*", "/other", kvit.other)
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


def state(hass: HomeAssistant, key: str, domain: str = "sensor") -> str:
    value = hass.states.get(entity_id(hass, key, domain))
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
    assert len(er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)) == 18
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
    retry = await hass.config_entries.flow.async_configure(flow["flow_id"], {CONF_API_KEY: "wrong"})
    assert retry["errors"] == {CONF_API_KEY: "invalid_auth"}
    assert not server.posts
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
        "https://kvit.local)",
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
    retry = await hass.config_entries.flow.async_configure(
        result["flow_id"], server.fields | {CONF_API_KEY: " "}
    )
    assert retry["errors"] == {CONF_API_KEY: "invalid_auth"}
    assert not server.posts
    result = await hass.config_entries.flow.async_configure(result["flow_id"], server.fields)
    assert result["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    assert state(hass, "bills") == "3"


async def start_pairing(hass: HomeAssistant, server: Server) -> dict[str, Any]:
    flows = hass.config_entries.flow
    form = await flows.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    return dict(await flows.async_configure(form["flow_id"], {CONF_URL: server.url + "/"}))


@pytest.mark.parametrize(
    ("status", "error"), [(202, "pair_pending"), (429, "pair_rate_limit"), (500, "cannot_connect")]
)
async def test_pairing(
    hass: HomeAssistant, server: Server, status: int, error: str, caplog: pytest.LogCaptureFixture
) -> None:
    form = await start_pairing(hass, server)
    assert server.posts == [{"action": "start", "app": "kvit"}]
    assert form["step_id"] == "pair"
    assert form["description_placeholders"] == {
        "user_code": "012345",
        "url": f"{server.url}/home-assistant?code=012345",
    }
    assert DEVICE_CODE not in str(form)
    server.pair_status = status
    flows = hass.config_entries.flow
    pending = await flows.async_configure(form["flow_id"], {})
    assert pending["step_id"] == "pair"
    assert pending["errors"] == {"base": error}
    assert pending["description_placeholders"] == form["description_placeholders"]
    assert DEVICE_CODE not in str(pending)

    server.pair_status = 200
    server.pair_response = {"api_key": KEY}
    result = await flows.async_configure(form["flow_id"], {})
    assert server.posts[1:] == [{"action": "redeem", "app": "kvit", "device_code": DEVICE_CODE}] * 2
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["result"].unique_id == INSTANCE
    assert result["data"] == server.fields
    await hass.async_block_till_done()
    assert state(hass, "bills") == "3"
    assert (
        len(er.async_entries_for_config_entry(er.async_get(hass), result["result"].entry_id)) == 18
    )
    assert DEVICE_CODE not in caplog.text
    assert KEY not in caplog.text


@pytest.mark.parametrize(
    ("status", "error"), [(503, "waiting"), (500, "invalid_response"), (204, "cannot_connect")]
)
async def test_retry_approved_key(
    hass: HomeAssistant, server: Server, status: int, error: str
) -> None:
    form = await start_pairing(hass, server)
    server.pair_response = {"api_key": KEY}
    server.status = status
    flows = hass.config_entries.flow
    retry = await flows.async_configure(form["flow_id"], {})
    assert retry["step_id"] == "verify"
    assert retry["errors"] == {"base": error}
    assert DEVICE_CODE not in str(retry)
    assert KEY not in str(retry)
    assert not hass.config_entries.async_entries(DOMAIN)

    server.pair_status = 410
    server.status = 200
    result = await flows.async_configure(form["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == server.fields
    assert len(server.posts) == 2


@pytest.mark.parametrize(
    ("status", "response", "error"),
    [
        (307, START, "redirected"),
        (404, START, "pair_unsupported"),
        (429, START, "pair_rate_limit"),
        (204, START, "pair_invalid"),
        (200, [], "pair_invalid"),
        (200, START | {"device_code": "A" * 64}, "pair_invalid"),
        (200, START | {"user_code": 123456}, "pair_invalid"),
        (200, START | {"user_code": "12345)"}, "pair_invalid"),
        (200, START | {"expires_in": 299}, "pair_invalid"),
    ],
)
async def test_start_error_and_manual_fallback(
    hass: HomeAssistant, server: Server, status: int, response: object, error: str
) -> None:
    server.pair_status = status
    server.pair_response = response
    flows = hass.config_entries.flow
    form = await flows.async_init(
        DOMAIN,
        context={"source": config_entries.SOURCE_USER},
        data=server.fields | {CONF_API_KEY: "  "},
    )
    assert form["step_id"] == "user"
    assert form["errors"] == {"base": error}
    assert DEVICE_CODE not in str(form)
    assert not server.redirected
    result = await flows.async_configure(form["flow_id"], server.fields)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert len(server.posts) == 1


@pytest.mark.parametrize(
    ("status", "key", "error"),
    [
        (410, KEY, "pair_expired"),
        (409, KEY, "pair_denied"),
        (307, KEY, "redirected"),
        (200, KEY + "a", "pair_invalid"),
        (200, KEY[:-1], "pair_invalid"),
        (200, KEY[:-1] + "+", "pair_invalid"),
        (200, None, "pair_invalid"),
        (200, KEY, "invalid_auth"),
    ],
)
async def test_redeem_error(
    hass: HomeAssistant, server: Server, status: int, key: str | None, error: str
) -> None:
    form = await start_pairing(hass, server)
    server.pair_status = status
    server.pair_response = {"api_key": key}
    server.status = 401
    result = await hass.config_entries.flow.async_configure(form["flow_id"], {})
    assert result["step_id"] == "user"
    assert result["errors"] == {"base": error}
    assert result["data_schema"] is not None
    assert {
        str(field): field.description["suggested_value"]
        for field in result["data_schema"].schema
        if field.description
    } == {CONF_URL: server.url}
    assert KEY not in str(result)
    assert DEVICE_CODE not in str(result)
    assert not server.redirected


@pytest.mark.parametrize("before_start", [True, False])
async def test_pairing_duplicate(hass: HomeAssistant, server: Server, before_start: bool) -> None:
    if before_start:
        await setup(hass, server)
        result = await start_pairing(hass, server)
        assert not server.posts
    else:
        form = await start_pairing(hass, server)
        await setup(hass, server)
        result = dict(await hass.config_entries.flow.async_configure(form["flow_id"], {}))
        assert len(server.posts) == 1
    assert result["reason"] == "already_configured"


async def test_pairing_timeout(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker, caplog: pytest.LogCaptureFixture
) -> None:
    url = "https://kvit.example.org"
    aioclient_mock.post(f"{url}/api/v1/home-assistant", exc=TimeoutError(DEVICE_CODE))
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}, data={CONF_URL: url}
    )
    assert form["errors"] == {"base": "cannot_connect"}
    assert DEVICE_CODE not in str(form)
    assert DEVICE_CODE not in caplog.text


async def test_seven_calendar_days_and_breakdown(hass: HomeAssistant, server: Server) -> None:
    server.summary.update(
        rechnungen=5,
        antworten=4,
        fristen={
            "2027-03-26": 1,
            "2027-03-27": 1,
            "2027-03-28": 3,
            "2027-03-29": 1,
            "2027-04-03": 1,
            "2027-04-04": 1,
        },
        rechnungsfristen={"2027-03-26": 1, "2027-03-28": 2, "2027-03-29": 1, "2027-04-03": 1},
        antwortfristen={"2027-03-27": 1, "2027-03-28": 1, "2027-04-04": 1},
    )
    entry = await setup(hass, server)
    assert state(hass, "open_tasks") == "9"
    assert state(hass, "week") == "5"
    assert state(hass, "due_tomorrow") == "1"
    assert state(hass, "oldest_overdue") == "2027-03-26"
    assert state(hass, "undated") == "1"
    assert state(hass, "bills_today") == "2"
    assert state(hass, "replies_today") == "1"
    assert state(hass, "bills_overdue") == "1"
    assert state(hass, "replies_overdue") == "1"
    assert state(hass, "due", "binary_sensor") == "on"
    server.summary.update(heute="2027-03-25")
    await refresh(hass, entry)
    assert state(hass, "due", "binary_sensor") == "off"
    assert state(hass, "oldest_overdue") == STATE_UNKNOWN
    assert state(hass, "bills_today") == "0"


async def test_old_kvit_does_not_invent_zeroes(hass: HomeAssistant, server: Server) -> None:
    await setup(hass, server)
    assert state(hass, "bills_today") == STATE_UNAVAILABLE
    assert state(hass, "replies_overdue") == STATE_UNAVAILABLE
    assert state(hass, "last_sync") == STATE_UNKNOWN
    assert state(hass, "valid", "binary_sensor") == "on"


@pytest.mark.parametrize(
    "changes",
    [
        {"heute": "9999-12-31"},
        {"abgleich_am": "2027-03-28T10:00:00"},
        {"abgleich_am": None},
        {"antwortfristen": {}},
        {
            "rechnungsfristen": {},
            "antwortfristen": {"2027-03-30": 1, "2027-03-28": 2, "2027-03-27": 1},
        },
        {
            "rechnungsfristen": {"2027-03-27": 1, "2027-03-28": 1},
            "antwortfristen": {"2027-03-30": 1},
        },
        {
            "rechnungsfristen": {"2027-03-27": 1, "2027-03-28": 2},
            "antwortfristen": {"2027-03-31": 1},
        },
    ],
)
def test_bad_deadline_breakdown(changes: dict[str, Any]) -> None:
    with pytest.raises(InvalidResponseError):
        parse_summary(SUMMARY | changes)


async def test_outage_and_restart(hass: HomeAssistant, server: Server) -> None:
    stamp = dt_util.utcnow().replace(microsecond=0).isoformat()
    server.summary.update(abgleich_am=stamp)
    entry = await setup(hass, server)
    server.status = 503
    await refresh(hass, entry)
    assert state(hass, "valid", "binary_sensor") == "off"
    assert state(hass, "due", "binary_sensor") == STATE_UNAVAILABLE
    assert state(hass, "open_tasks") == STATE_UNAVAILABLE
    assert state(hass, "last_sync") == stamp
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert state(hass, "valid", "binary_sensor") == "off"
    assert state(hass, "last_sync") == stamp
    assert state(hass, "open_tasks") == STATE_UNAVAILABLE
    server.status = 200
    await refresh(hass, entry)
    assert state(hass, "valid", "binary_sensor") == "on"
    assert state(hass, "open_tasks") == "5"


async def test_diagnostics_contain_only_capability_flags(
    hass: HomeAssistant, server: Server
) -> None:
    server.summary.update(betraege={"summen": {"EUR": 4999}, "ohne_betrag": 0})
    entry = await setup(hass, server)
    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert diag["totals_available"]
    assert all(type(v) is bool for v in diag.values())
    server.status = 503
    await refresh(hass, entry)
    assert not any((await async_get_config_entry_diagnostics(hass, entry)).values())


async def ask(hass: HomeAssistant, text: str, lang: str = "de") -> str:
    result = await conversation.async_converse(hass, text, None, Context(), language=lang)
    return str(result.response.speech["plain"]["speech"])


async def test_assist_answers_and_outage(hass: HomeAssistant, server: Server) -> None:
    assert await async_setup_component(hass, "homeassistant", {})
    assert await async_setup_component(hass, "conversation", {})
    server.summary.update(betraege={"summen": {"EUR": 4999}, "ohne_betrag": 0})
    entry = await setup(hass, server)
    assert await ask(hass, "Was ist bei Kvit offen?") == "Offen sind 3 Rechnungen und 2 Antworten."
    assert await ask(hass, "Was ist heute in Kvit fällig?") == "Heute sind 2 Aufgaben fällig."
    assert (
        await ask(hass, "Was ist morgen bei Kvit fällig?") == "Morgen sind keine Aufgaben fällig."
    )
    assert await ask(hass, "Was ist in Kvit überfällig?") == "Überfällig ist eine Aufgabe."
    assert "28.03.2027" in await ask(hass, "Wann ist die nächste Frist in Kvit?")
    assert "aktuelle Daten" in await ask(hass, "Ist Kvit aktuell?")
    assert "3 tasks" in await ask(hass, "What is due in Kvit in the next seven days?", "en")
    assert "one" in (await ask(hass, "What is overdue in Kvit?", "en")).lower()
    assert "3 bills and 2 replies" in await ask(hass, "What is open in Kvit?", "en")
    server.summary.update(rechnungen=0, antworten=0, fristen={})
    del server.summary["betraege"]
    await refresh(hass, entry)
    assert "keine gemeinsamen Rechnungen" in await ask(hass, "Was ist bei Kvit offen?")
    assert "keine Frist" in await ask(hass, "Wann ist die nächste Frist in Kvit?")
    server.status = 503
    await refresh(hass, entry)
    assert "keine bestätigten Daten" in await ask(hass, "Was ist bei Kvit offen?")
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert "nicht verbunden" in await ask(hass, "Was ist bei Kvit offen?")


async def test_assist_never_guesses_household(hass: HomeAssistant, server: Server) -> None:
    first = await setup(hass, server)
    hass.config_entries.async_update_entry(first, title="Ferienhaus")
    server.summary.update(
        instanz_id="11111111-2222-4444-8111-111111111112",
        rechnungen=0,
        antworten=1,
        fristen={"2027-03-20": 1},
    )
    second = await setup(hass, server)
    hass.config_entries.async_update_entry(second, title="Zuhause")
    assert await async_setup_component(hass, "homeassistant", {})
    assert await async_setup_component(hass, "conversation", {})
    await hass.async_block_till_done()
    assert "eindeutigen Haushalt" in await ask(hass, "Was ist bei Kvit offen?")
    assert "3 Rechnungen" in await ask(hass, "Was ist bei Kvit offen im Haushalt Ferienhaus?")
    assert "eine Antwort" in await ask(hass, "Was ist bei Kvit offen im Haushalt Zuhause?")
    assert "only overdue" in await ask(hass, "When is the next deadline in Kvit for Zuhause?", "en")
    result = await intent.async_handle(
        hass,
        "test",
        "KvitStatus",
        {"topic": {"value": "open"}, "household": {"value": "Ferienhaus"}},
        language="de",
    )
    assert "3 Rechnungen" in result.speech["plain"]["speech"]


@pytest.mark.parametrize("wrong_household", [True, False])
async def test_keyless_reauth(hass: HomeAssistant, server: Server, wrong_household: bool) -> None:
    entry = await setup(hass, server)
    original = entity_id(hass, "open_tasks")
    server.key = "kvit_ha_" + "c" * 43
    await refresh(hass, entry)
    flows = hass.config_entries.flow
    (flow,) = flows.async_progress_by_handler(DOMAIN)
    pairing = await flows.async_configure(flow["flow_id"], {})
    assert pairing["step_id"] == "pair"
    server.pair_status = 410
    retry = await flows.async_configure(flow["flow_id"], {})
    assert retry["step_id"] == "reauth_confirm"
    assert retry["errors"] == {"base": "pair_expired"}
    server.pair_status = 200
    await flows.async_configure(flow["flow_id"], {})
    server.pair_response = {"api_key": server.key}
    if wrong_household:
        server.summary.update(instanz_id="11111111-2222-4444-8111-111111111112")
    result = await flows.async_configure(flow["flow_id"], {})
    await hass.async_block_till_done()
    if wrong_household:
        assert result["reason"] == "wrong_instance"
        assert entry.data[CONF_API_KEY] == KEY
    else:
        assert result["reason"] == "reauth_successful"
        assert entry.data[CONF_API_KEY] == server.key
        assert state(hass, "open_tasks") == "5"
    assert entity_id(hass, "open_tasks") == original


async def test_stale_data_expires_before_the_next_poll(hass: HomeAssistant, server: Server) -> None:
    now = dt_util.utcnow()
    server.summary.update(abgleich_am=(now - timedelta(minutes=4, seconds=45)).isoformat())
    entry = await setup(hass, server)
    assert state(hass, "valid", "binary_sensor") == "on"
    async_fire_time_changed(hass, now + timedelta(seconds=16))
    await hass.async_block_till_done()
    assert state(hass, "valid", "binary_sensor") == "off"
    assert state(hass, "due", "binary_sensor") == STATE_UNAVAILABLE
    server.summary["abgleich_am"] = (now - timedelta(minutes=5)).isoformat()
    await refresh(hass, entry)
    assert state(hass, "valid", "binary_sensor") == "off"
    server.summary["abgleich_am"] = now.isoformat()
    await refresh(hass, entry)
    assert state(hass, "valid", "binary_sensor") == "on"
