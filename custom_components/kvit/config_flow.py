"""Set up a Kvit server, change its address or replace a revoked key."""

from collections.abc import Mapping
import re
from typing import Any

import probatio as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_API_KEY, CONF_URL
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType

from .api import (
    InvalidKeyError,
    InvalidResponseError,
    KvitError,
    NoDataError,
    async_summary,
    base_url,
)
from .const import DOMAIN

KEY = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))
ADDRESS = TextSelector(TextSelectorConfig(type=TextSelectorType.URL))


class KvitConfigFlow(ConfigFlow, domain=DOMAIN):
    """Connect to a single household per entry."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Set up a new household."""
        return await self._form("user", user_input)

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the configured URL and key together."""
        return await self._form("reconfigure", user_input)

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        """Start reauthentication after a key has been revoked."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Replace only the key, keeping the trusted address."""
        return await self._form("reauth_confirm", user_input)

    async def _form(self, step: str, values: dict[str, Any] | None) -> ConfigFlowResult:
        reauth = step == "reauth_confirm"
        entry = (
            self._get_reauth_entry()
            if reauth
            else self._get_reconfigure_entry()
            if step == "reconfigure"
            else None
        )
        address = entry.data[CONF_URL] if entry else ""
        errors = {}
        if values is not None:
            if not reauth:
                address = values[CONF_URL]
            url = base_url(address)
            key = values[CONF_API_KEY].strip()
            if not url:
                errors[CONF_URL] = "invalid_url"
            elif not re.fullmatch(r"kvit_ha_[a-zA-Z0-9_-]{43}", key):
                errors[CONF_API_KEY] = "invalid_auth"
            else:
                try:
                    summary = await async_summary(async_get_clientsession(self.hass), url, key)
                except InvalidKeyError:
                    errors["base"] = "invalid_auth"
                except NoDataError:
                    errors["base"] = "waiting"
                except InvalidResponseError:
                    errors["base"] = "invalid_response"
                except KvitError:
                    errors["base"] = "cannot_connect"
                else:
                    await self.async_set_unique_id(summary.instance_id)
                    data = {CONF_URL: url, CONF_API_KEY: key}
                    if entry:
                        self._abort_if_unique_id_mismatch(reason="wrong_instance")
                        return self.async_update_reload_and_abort(entry, data_updates=data)
                    self._abort_if_unique_id_configured()
                    return self.async_create_entry(title="Kvit", data=data)
        fields = {} if reauth else {vol.Required(CONF_URL): ADDRESS}
        fields[vol.Required(CONF_API_KEY)] = KEY
        return self.async_show_form(
            step_id=step,
            data_schema=self.add_suggested_values_to_schema(
                vol.Schema(fields), {CONF_URL: address} if not reauth else {}
            ),
            errors=errors,
            description_placeholders={"url": address}
            if reauth
            else {"example_url": "https://kvit.example.org"}
            if step == "user"
            else None,
        )
