"""Connection health only, without URLs, identifiers, deadlines, counts or sums."""

from homeassistant.core import HomeAssistant

from .coordinator import KvitConfigEntry


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: KvitConfigEntry
) -> dict[str, bool]:
    """Describe available features without disclosing any household data."""
    coordinator = entry.runtime_data
    data = coordinator.data_or_none if coordinator.last_update_success else None
    return {
        "valid": data is not None,
        "sync_time_available": data is not None and data.synced_at is not None,
        "deadline_breakdown_available": data is not None and data.bill_deadlines is not None,
        "totals_available": data is not None and data.totals is not None,
    }
