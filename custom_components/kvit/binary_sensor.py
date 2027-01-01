"""Indicators for the household's deadlines and the validity of the shared data."""

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import KvitConfigEntry
from .entity import KvitEntity

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant, entry: KvitConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Add the two indicators."""
    async_add_entities(
        [
            KvitDue(
                entry.runtime_data,
                BinarySensorEntityDescription(
                    key="due",
                    translation_key="due",
                    device_class=BinarySensorDeviceClass.PROBLEM,
                ),
            ),
            KvitValid(
                entry.runtime_data,
                BinarySensorEntityDescription(
                    key="valid",
                    translation_key="valid",
                    entity_category=EntityCategory.DIAGNOSTIC,
                ),
            ),
        ]
    )


class KvitDue(KvitEntity, BinarySensorEntity):
    """Report tasks due by today, never an all-clear during an outage."""

    @property
    def is_on(self) -> bool | None:
        """Return whether a task needs attention today."""
        if not self.available:
            return None
        data = self.coordinator.data
        return data.today_count + data.overdue > 0


class KvitValid(KvitEntity, BinarySensorEntity):
    """Stay readable when Paperless or Kvit is down."""

    @property
    def available(self) -> bool:
        """Always report whether the poll succeeded."""
        return True

    @property
    def is_on(self) -> bool:
        """Only report confirmed data as current."""
        return self.coordinator.last_update_success
