"""Shared counts, deadlines and optional totals by currency."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
import re

from homeassistant.components.sensor import (
    RestoreSensor,
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .api import Summary
from .coordinator import KvitConfigEntry, KvitCoordinator
from .entity import KvitEntity

PARALLEL_UPDATES = 0


@dataclass(frozen=True, kw_only=True)
class KvitSensorDescription(SensorEntityDescription):
    """How to read one value from a summary."""

    value: Callable[[Summary], int | date | Decimal | None]
    financial: bool = False
    split: bool = False


COUNTS = (
    KvitSensorDescription(key="bills", translation_key="bills", value=lambda s: s.bills),
    KvitSensorDescription(key="replies", translation_key="replies", value=lambda s: s.replies),
    KvitSensorDescription(
        key="due_today", translation_key="due_today", value=lambda s: s.today_count
    ),
    KvitSensorDescription(
        key="overdue",
        translation_key="overdue",
        value=lambda s: s.overdue,
    ),
    KvitSensorDescription(
        key="next_due",
        translation_key="next_due",
        device_class=SensorDeviceClass.DATE,
        value=lambda s: s.next_due,
    ),
    KvitSensorDescription(
        key="open_tasks", translation_key="open_tasks", value=lambda s: s.open_tasks
    ),
    KvitSensorDescription(
        key="due_tomorrow", translation_key="due_tomorrow", value=lambda s: s.tomorrow
    ),
    KvitSensorDescription(key="week", translation_key="week", value=lambda s: s.week),
    KvitSensorDescription(
        key="undated",
        translation_key="undated",
        value=lambda s: s.open_tasks - sum(s.deadlines.values()),
    ),
    KvitSensorDescription(
        key="oldest_overdue",
        translation_key="oldest_overdue",
        device_class=SensorDeviceClass.DATE,
        value=lambda s: min((day for day in s.deadlines if day < s.today), default=None),
    ),
    KvitSensorDescription(
        key="bills_today",
        translation_key="bills_today",
        split=True,
        value=lambda s: (s.bill_deadlines or {}).get(s.today, 0),
    ),
    KvitSensorDescription(
        key="replies_today",
        translation_key="replies_today",
        split=True,
        value=lambda s: (s.reply_deadlines or {}).get(s.today, 0),
    ),
    KvitSensorDescription(
        key="bills_overdue",
        translation_key="bills_overdue",
        split=True,
        value=lambda s: sum(n for day, n in (s.bill_deadlines or {}).items() if day < s.today),
    ),
    KvitSensorDescription(
        key="replies_overdue",
        translation_key="replies_overdue",
        split=True,
        value=lambda s: sum(n for day, n in (s.reply_deadlines or {}).items() if day < s.today),
    ),
)

MISSING = KvitSensorDescription(
    key="missing", translation_key="missing", financial=True, value=lambda s: s.missing
)


def _total(currency: str) -> KvitSensorDescription:
    return KvitSensorDescription(
        key=f"total_{currency}",
        translation_key="total",
        financial=True,
        device_class=SensorDeviceClass.MONETARY,
        native_unit_of_measurement=currency,
        value=lambda s: Decimal(s.totals.get(currency, 0)) / 100 if s.totals is not None else None,
    )


async def async_setup_entry(
    hass: HomeAssistant, entry: KvitConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Discover currencies as bills arrive. Keep reporting zero once paid."""
    coordinator = entry.runtime_data
    async_add_entities(KvitSensor(coordinator, d) for d in COUNTS)
    async_add_entities(
        [
            KvitLastSync(
                coordinator,
                SensorEntityDescription(
                    key="last_sync",
                    translation_key="last_sync",
                    device_class=SensorDeviceClass.TIMESTAMP,
                    entity_category=EntityCategory.DIAGNOSTIC,
                ),
            )
        ]
    )
    prefix = f"{entry.unique_id}_total_"
    known = {
        e.unique_id.removeprefix(prefix)
        for e in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
        if e.unique_id.startswith(prefix)
        and re.fullmatch("[A-Z]{3}", e.unique_id.removeprefix(prefix))
    }
    added: set[str] = set()

    @callback
    def add_totals() -> None:
        if not coordinator.last_update_success or (totals := coordinator.data.totals) is None:
            return
        if not added:
            async_add_entities([KvitSensor(coordinator, MISSING)])
        currencies = (known | {"EUR"} | totals.keys()) - added
        if currencies:
            async_add_entities([KvitSensor(coordinator, _total(c)) for c in sorted(currencies)])
            added.update(currencies)

    add_totals()
    entry.async_on_unload(coordinator.async_add_listener(add_totals))


class KvitSensor(KvitEntity, SensorEntity):
    """A read-only value from the household summary."""

    entity_description: KvitSensorDescription

    def __init__(self, coordinator: KvitCoordinator, description: KvitSensorDescription) -> None:
        super().__init__(coordinator, description)
        if currency := description.native_unit_of_measurement:
            self._attr_translation_placeholders = {"currency": currency}

    @property
    def available(self) -> bool:
        """Withdraw previously shared amounts on the first poll after opt-out."""
        description = self.entity_description
        return (
            super().available
            and (not description.financial or self.coordinator.data.totals is not None)
            and (not description.split or self.coordinator.data.bill_deadlines is not None)
        )

    @property
    def native_value(self) -> int | date | Decimal | None:
        """Return the count, date or amount in the original currency."""
        if (data := self.coordinator.data_or_none) is None or not self.available:
            return None
        return self.entity_description.value(data)


class KvitLastSync(KvitEntity, RestoreSensor):
    """Remember only the timestamp when Home Assistant starts without a connection."""

    _restored: datetime | None = None

    async def async_added_to_hass(self) -> None:
        """Recover the server timestamp, never restore counts or money."""
        await super().async_added_to_hass()
        if self.coordinator.data_or_none is None:
            stored = await self.async_get_last_sensor_data()
            if stored and isinstance(stored.native_value, datetime):
                self._restored = stored.native_value

    @property
    def available(self) -> bool:
        """A failed poll does not invalidate the previous sync time."""
        return True

    @property
    def native_value(self) -> datetime | None:
        """Show the last successful sync, or unknown on older Kvit versions."""
        data = self.coordinator.data_or_none
        return data.synced_at if data else self._restored
