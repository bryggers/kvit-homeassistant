"""Set up a Kvit server, change its address or replace a revoked key."""

from collections.abc import Mapping
from typing import Any

import probatio as vol

from homeassistant.config_entries import SOURCE_REAUTH, ConfigEntry, ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_API_KEY, CONF_URL
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType

from .api import (
    KEY_PATTERN,
    InvalidKeyError,
    InvalidResponseError,
    KvitError,
    NoDataError,
    async_summary,
    base_url,
)
from .const import DOMAIN
from .pairing import Pairing, PairingError

KEY = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))
ADDRESS = TextSelector(TextSelectorConfig(type=TextSelectorType.URL))


class KvitConfigFlow(ConfigFlow, domain=DOMAIN):
    """Connect to a single household per entry."""

    VERSION = 1

    _pairing: Pairing
    _approved: tuple[str, str]

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Set up a new household by confirmation or with an existing key."""
        return await self._form("user", user_input)

    @property
    def _initial_step(self) -> str:
        return "reauth_confirm" if self.source == SOURCE_REAUTH else "user"

    async def _start_pairing(self, url: str) -> ConfigFlowResult:
        self._async_abort_entries_match({CONF_URL: url})
        try:
            self._pairing = await Pairing.async_start(async_get_clientsession(self.hass), url)
        except PairingError as err:
            return self._show_form(self._initial_step, url, {"base": str(err)})
        return await self.async_step_pair()

    async def async_step_pair(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Wait for a Paperless superuser to approve the number in Kvit."""
        pairing = self._pairing
        errors = {}
        if user_input is not None:
            self._async_abort_entries_match({CONF_URL: pairing.url})
            try:
                key = await pairing.async_redeem(async_get_clientsession(self.hass))
            except PairingError as err:
                errors["base"] = str(err)
                if str(err) not in ("pair_pending", "pair_rate_limit", "cannot_connect"):
                    del self._pairing
                    return self._show_form(self._initial_step, pairing.url, errors)
            else:
                del self._pairing
                self._approved = (pairing.url, key)
                return await self.async_step_verify()

        return self.async_show_form(
            step_id="pair",
            errors=errors,
            description_placeholders={
                "user_code": pairing.user_code,
                "url": f"{pairing.url}/home-assistant?code={pairing.user_code}",
            },
        )

    async def async_step_verify(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Retry the summary with the approved key. The code can only be redeemed once."""
        url, key = self._approved
        entry = self._get_reauth_entry() if self.source == SOURCE_REAUTH else None
        return await self._connect("verify", url, key, entry)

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
        if values is None:
            return self._show_form(step, address, {})
        url = base_url(address if reauth else values[CONF_URL])
        if not url:
            return self._show_form(step, "", {CONF_URL: "invalid_url"})
        key = values.get(CONF_API_KEY, "").strip()
        if step != "reconfigure" and not key:
            return await self._start_pairing(url)
        if not KEY_PATTERN.fullmatch(key):
            return self._show_form(step, url, {CONF_API_KEY: "invalid_auth"})
        return await self._connect(step, url, key, entry)

    async def _connect(
        self, step: str, url: str, key: str, entry: ConfigEntry | None = None
    ) -> ConfigFlowResult:
        """Check the key and household before storing credentials."""
        try:
            summary = await async_summary(async_get_clientsession(self.hass), url, key)
        except InvalidKeyError:
            if step == "verify":
                del self._approved
                step = self._initial_step
            error = "invalid_auth"
        except NoDataError:
            error = "waiting"
        except InvalidResponseError:
            error = "invalid_response"
        except KvitError:
            error = "cannot_connect"
        else:
            await self.async_set_unique_id(summary.instance_id)
            data = {CONF_URL: url, CONF_API_KEY: key}
            if entry:
                self._abort_if_unique_id_mismatch(reason="wrong_instance")
                return self.async_update_reload_and_abort(entry, data_updates=data)
            self._abort_if_unique_id_configured()
            return self.async_create_entry(title="Kvit", data=data)
        if step == "verify":
            return self.async_show_form(step_id=step, errors={"base": error})
        return self._show_form(step, url, {"base": error})

    def _show_form(self, step: str, address: str, errors: dict[str, str]) -> ConfigFlowResult:
        """Only suggest the validated address, never the key."""
        reauth = step == "reauth_confirm"
        fields: dict[vol.Marker, TextSelector] = {}
        if not reauth:
            fields[vol.Required(CONF_URL)] = ADDRESS
        key_field = vol.Required if step == "reconfigure" else vol.Optional
        fields[key_field(CONF_API_KEY)] = KEY
        return self.async_show_form(
            step_id=step,
            data_schema=self.add_suggested_values_to_schema(
                vol.Schema(fields), {CONF_URL: address} if address and not reauth else {}
            ),
            errors=errors,
            description_placeholders={"url": address}
            if reauth
            else {"example_url": "https://kvit.example.org"}
            if step == "user"
            else None,
        )
