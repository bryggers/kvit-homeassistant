"""A read-only all-day calendar with one entry per due date."""

from datetime import date, datetime, time, timedelta

from homeassistant.components.calendar import (
    CalendarEntity,
    CalendarEntityDescription,
    CalendarEvent,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .coordinator import KvitConfigEntry
from .entity import KvitEntity

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant, entry: KvitConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the shared calendar."""
    description = CalendarEntityDescription(key="deadlines", translation_key="deadlines")
    async_add_entities([KvitCalendar(entry.runtime_data, description)])


class KvitCalendar(KvitEntity, CalendarEntity):
    """Group shared deadlines by day, without document identifiers or titles."""

    def _event(self, day: date) -> CalendarEvent:
        count = self.coordinator.data.deadlines[day]
        if self.hass.config.language == "de":
            title = "1 Frist" if count == 1 else f"{count} Fristen"
        else:
            title = "1 deadline" if count == 1 else f"{count} deadlines"
        return CalendarEvent(
            uid=day.isoformat(), summary=title, start=day, end=day + timedelta(days=1)
        )

    @property
    def event(self) -> CalendarEvent | None:
        """Return the current or next event."""
        if not self.available:
            return None
        day = self.coordinator.data.next_due
        return self._event(day) if day else None

    async def async_get_events(
        self, hass: HomeAssistant, start_date: datetime, end_date: datetime
    ) -> list[CalendarEvent]:
        """Include dates overlapping the requested interval, excluding its end."""
        if not self.available:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="unavailable")
        start, end = dt_util.as_local(start_date), dt_util.as_local(end_date)
        if start >= end:
            return []
        return [
            self._event(day)
            for day in sorted(self.coordinator.data.deadlines)
            if day >= start.date()
            and (day < end.date() or (day == end.date() and end.time() != time.min))
        ]
