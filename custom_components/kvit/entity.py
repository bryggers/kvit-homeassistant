"""Shared Kvit service and stable entity identifiers."""

from homeassistant.const import CONF_URL
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity import EntityDescription
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import KvitCoordinator


class KvitEntity(CoordinatorEntity[KvitCoordinator]):
    """An entity belonging to a Kvit server."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: KvitCoordinator, description: EntityDescription) -> None:
        super().__init__(coordinator)
        self.entity_description = description
        instance = coordinator.config_entry.unique_id or coordinator.config_entry.entry_id
        self._attr_unique_id = f"{instance}_{description.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, instance)},
            name="Kvit",
            manufacturer="Bryggers",
            model="Kvit",
            entry_type=DeviceEntryType.SERVICE,
            configuration_url=coordinator.config_entry.data[CONF_URL] + "/offen",
        )
