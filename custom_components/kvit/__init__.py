"""Kvit for Home Assistant."""

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryNotReady
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.update_coordinator import UpdateFailed

from .const import DOMAIN, PLATFORMS
from .coordinator import KvitConfigEntry, KvitCoordinator

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup_entry(hass: HomeAssistant, entry: KvitConfigEntry) -> bool:
    """Set up Kvit from a config entry."""
    coordinator = KvitCoordinator(hass, entry)
    try:
        await coordinator.async_config_entry_first_refresh()
    except ConfigEntryNotReady:
        # Keep the validity sensor available across restarts. Polling retries the request.
        if not isinstance(coordinator.last_exception, UpdateFailed):
            raise
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: KvitConfigEntry) -> bool:
    """Unload Kvit entities and stop polling."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
