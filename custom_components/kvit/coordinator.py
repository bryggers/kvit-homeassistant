"""One shared poll for all Kvit entities."""

from datetime import timedelta
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_API_KEY, CONF_URL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import InvalidKeyError, KvitError, Summary, async_summary
from .const import DOMAIN

type KvitConfigEntry = ConfigEntry[KvitCoordinator]


class KvitCoordinator(DataUpdateCoordinator[Summary]):
    """Keep the last valid household summary."""

    config_entry: KvitConfigEntry

    def __init__(self, hass: HomeAssistant, entry: KvitConfigEntry) -> None:
        super().__init__(
            hass,
            logging.getLogger(__name__),
            name=DOMAIN,
            config_entry=entry,
            update_interval=timedelta(minutes=1),
            always_update=False,
        )

    async def _async_update_data(self) -> Summary:
        entry = self.config_entry
        try:
            summary = await async_summary(
                async_get_clientsession(self.hass), entry.data[CONF_URL], entry.data[CONF_API_KEY]
            )
        except InvalidKeyError as err:
            raise ConfigEntryAuthFailed(
                translation_domain=DOMAIN, translation_key="invalid_auth"
            ) from err
        except KvitError as err:
            raise UpdateFailed(translation_domain=DOMAIN, translation_key="unavailable") from err
        if summary.instance_id != entry.unique_id:
            raise UpdateFailed(translation_domain=DOMAIN, translation_key="wrong_instance")
        return summary
