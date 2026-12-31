ARG APP_IMAGE=ghcr.io/bryggers/kvit:0.8.10
FROM ${APP_IMAGE} AS upstream
FROM ghcr.io/home-assistant/base:3.24

ARG BUILD_ARCH
ARG BUILD_VERSION=0.8.10

RUN apk add --no-cache icu-data-full nodejs-current postgresql18 postgresql18-client su-exec tzdata \
    && addgroup -S appdata && addgroup -g 1001 kvit && adduser -D -u 1001 -G kvit kvit

WORKDIR /app
COPY --from=upstream /app/ /app/
COPY server.mjs supervisor.mjs pairing.mjs setup.mjs options.mjs ./
COPY rootfs/ /
RUN chmod 644 /app/server.mjs /app/supervisor.mjs /app/setup.mjs /app/pairing.mjs /app/options.mjs \
    && chmod 755 /etc /usr /usr/local /usr/local/bin /usr/local/bin/backup-* /usr/local/bin/database \
    /etc/s6-overlay/s6-rc.d/postgres/run /etc/s6-overlay/s6-rc.d/postgres/finish \
    /etc/s6-overlay/s6-rc.d/paperless/run /etc/s6-overlay/s6-rc.d/paperless/finish \
    /etc/s6-overlay/s6-rc.d/web/run /etc/s6-overlay/s6-rc.d/web/finish

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10m --retries=3 \
    CMD curl -fsS -o /dev/null http://127.0.0.1:3000/gesundheit || exit 1

LABEL io.hass.name="Kvit" \
      io.hass.description="Dokumente aus Paperless-ngx durchsehen, Rechnungen und Fristen im Blick behalten" \
      io.hass.arch="${BUILD_ARCH}" \
      io.hass.type="addon" \
      io.hass.version="${BUILD_VERSION}" \
      org.opencontainers.image.source="https://github.com/bryggers/kvit-homeassistant" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
