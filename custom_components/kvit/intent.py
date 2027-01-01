"""Read-only German and English Assist queries about shared deadlines."""

from typing import TYPE_CHECKING, Any

import probatio as vol

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import intent
from homeassistant.setup import async_when_setup

from .api import Summary
from .const import DOMAIN
from .coordinator import KvitConfigEntry

if TYPE_CHECKING:
    from hassil.recognize import RecognizeResult

    from homeassistant.components.conversation import ConversationInput


_QUESTIONS = {
    "open": ("Was ist (in|bei) Kvit [noch] offen", "What is [still] open in Kvit"),
    "today": ("Was ist heute (in|bei) Kvit fällig", "What is due today in Kvit"),
    "tomorrow": ("Was ist morgen (in|bei) Kvit fällig", "What is due tomorrow in Kvit"),
    "week": (
        "Was ist in den nächsten (sieben|7) Tagen in Kvit fällig",
        "What is due in Kvit in the next (seven|7) days",
    ),
    "overdue": ("Was ist (in|bei) Kvit überfällig", "What is overdue in Kvit"),
    "next": ("Wann ist die nächste Frist (in|bei) Kvit", "When is the next deadline in Kvit"),
    "sync": ("Ist Kvit aktuell", "Is Kvit up to date"),
}


def _count(number: int, one: str, many: str) -> str:
    return one if number == 1 else f"{number} {many}"


def _say(data: Summary, topic: str, de: bool) -> str:
    """Only speak counts and dates, even when sums are shared."""
    if topic == "sync":
        return (
            "Kvit hat aktuelle Daten von Paperless."
            if de
            else "Kvit has current data from Paperless."
        )
    if topic == "open":
        if de:
            bills = _count(data.bills, "eine Rechnung", "Rechnungen")
            replies = _count(data.replies, "eine Antwort", "Antworten")
            if not data.open_tasks:
                return "Es sind keine gemeinsamen Rechnungen oder Antworten offen."
            if not data.bills or not data.replies:
                what = bills if data.bills else replies
                verb = "ist" if data.open_tasks == 1 else "sind"
                return f"Offen {verb} {what}."
            return f"Offen sind {bills} und {replies}."
        bills = _count(data.bills, "one bill", "bills")
        replies = _count(data.replies, "one reply", "replies")
        return f"You have {bills} and {replies} pending."
    if topic == "next":
        if day := data.next_due:
            return (
                f"Die nächste Frist ist am {day:%d.%m.%Y}."
                if de
                else f"The next deadline is {day:%Y-%m-%d}."
            )
        if data.overdue:
            return "Es gibt nur überfällige Fristen." if de else "There are only overdue deadlines."
        return "Es ist keine Frist eingetragen." if de else "No deadlines are set."
    number, german, english = {
        "today": (data.today_count, "Heute", "due today"),
        "tomorrow": (data.tomorrow, "Morgen", "due tomorrow"),
        "week": (data.week, "In den nächsten sieben Tagen", "due in the next seven days"),
        "overdue": (data.overdue, "Überfällig", "overdue"),
    }[topic]
    if de:
        tasks = _count(number, "eine Aufgabe", "Aufgaben") if number else "keine Aufgaben"
        verb = "ist" if number == 1 else "sind"
        suffix = "" if topic == "overdue" else " fällig"
        return f"{german} {verb} {tasks}{suffix}."
    tasks = _count(number, "One task", "tasks") if number else "No tasks"
    verb = "is" if number == 1 else "are"
    return f"{tasks} {verb} {english}."


def _answer(hass: HomeAssistant, topic: str, language: str, household: str | None) -> str:
    """Require one unambiguous entry, including while another entry is offline."""
    de = language.startswith("de")
    entries = hass.config_entries.async_entries(
        DOMAIN, include_ignore=False, include_disabled=False
    )
    if not entries:
        return "Kvit ist nicht verbunden." if de else "Kvit is not connected."
    if household:
        entries = [e for e in entries if e.title.strip().casefold() == household.strip().casefold()]
    if len(entries) != 1:
        return (
            "Bitte nenne einen eindeutigen Haushalt, etwa im Haushalt Ferienhaus."
            if de
            else "Please specify a single household, for example for Holiday Home."
        )
    entry: KvitConfigEntry = entries[0]
    if entry.state is not ConfigEntryState.LOADED or not entry.runtime_data.last_update_success:
        return (
            "Kvit hat gerade keine bestätigten Daten."
            if de
            else "Kvit has no confirmed data right now."
        )
    return _say(entry.runtime_data.data, topic, de)


class KvitStatus(intent.IntentHandler):
    """Provide the same read-only queries for custom sentences."""

    intent_type = "KvitStatus"

    @property
    def slot_schema(self) -> dict[Any, Any]:
        """Accept only known questions and an optional household name."""
        return {vol.Required("topic"): vol.In(_QUESTIONS), vol.Optional("household"): str}

    async def async_handle(self, intent_obj: intent.Intent) -> intent.IntentResponse:
        """Return the requested counts or dates."""
        slots = self.async_validate_slots(intent_obj.slots)
        name = slots["household"]["value"] if "household" in slots else None
        response = intent_obj.create_response()
        response.response_type = intent.IntentResponseType.QUERY_ANSWER
        response.async_set_speech(
            _answer(intent_obj.hass, slots["topic"]["value"], intent_obj.language, name)
        )
        return response


async def _sentences(hass: HomeAssistant, _domain: str) -> None:
    """Install commands only when the optional conversation component is loaded."""
    from homeassistant.components.conversation.agent_manager import get_agent_manager  # noqa: PLC0415

    manager = get_agent_manager(hass)
    for topic, (de, en) in _QUESTIONS.items():

        async def respond(
            user: ConversationInput, result: RecognizeResult, key: str = topic
        ) -> str:
            name = result.entities.get("household")
            return _answer(hass, key, user.language, name.text if name else None)

        manager.register_trigger(
            [de + " [im Haushalt {household}]", en + " [for {household}]"], respond
        )


async def async_setup_intents(hass: HomeAssistant) -> None:
    """Home Assistant registers the platform once for all Kvit instances."""
    intent.async_register(hass, KvitStatus())
    async_when_setup(hass, "conversation", _sentences)
