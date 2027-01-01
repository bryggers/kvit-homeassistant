"""Shared counts, deadlines and optional totals by currency."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
import re

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorEntityDescription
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


COUNTS = (
    KvitSensorDescription(key="bills", translation_key="bills", value=lambda s: s.bills),
    KvitSensorDescription(key="replies", translation_key="replies", value=lambda s: s.replies),
    KvitSensorDescription(
        key="due_today", translation_key="due_today", value=lambda s: s.deadlines.get(s.today, 0)
    ),
    KvitSensorDescription(
        key="overdue",
        translation_key="overdue",
        value=lambda s: sum(n for day, n in s.deadlines.items() if day < s.today),
    ),
    KvitSensorDescription(
        key="next_due",
        translation_key="next_due",
        device_class=SensorDeviceClass.DATE,
        value=lambda s: s.next_due,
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
        totals = coordinator.data.totals
        if totals is None or not coordinator.last_update_success:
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
        return super().available and (
            not self.entity_description.financial or self.coordinator.data.totals is not None
        )

    @property
    def native_value(self) -> int | date | Decimal | None:
        """Return the count, date or amount in the original currency."""
        return self.entity_description.value(self.coordinator.data)
