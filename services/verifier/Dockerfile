# One runtime dependency (qrcode-svg, MIT, no transitive deps) for rendering the
# presentation request as a scannable QR. Installed with `npm ci` from the
# committed lockfile so the image is reproducible.
FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src

# IP-to-country table for anonymous usage counts: DB-IP "IP to Country Lite",
# CC BY 4.0 (attribution required on the sandbox page). Kept gzipped; read with
# node:zlib. DBIP_MONTH is pinned below (an ARG default cannot run `date`), so
# bump it, or pass --build-arg DBIP_MONTH=$(date +%Y-%m), to get a newer table.
# If that month is not published yet (404) the build falls back to the previous
# month.
ARG DBIP_MONTH=2026-12
RUN mkdir -p /app/data /data && chown node /data \
 && base=https://download.db-ip.com/free \
 && if wget -q -O /app/data/dbip-country.csv.gz "$base/dbip-country-lite-${DBIP_MONTH}.csv.gz"; then \
      echo "DB-IP table: ${DBIP_MONTH}"; \
    else \
      y=${DBIP_MONTH%-*}; m=${DBIP_MONTH#*-}; m=$((10#$m - 1)); \
      if [ "$m" -eq 0 ]; then m=12; y=$((y - 1)); fi; \
      prev=$(printf '%04d-%02d' "$y" "$m") \
      && wget -q -O /app/data/dbip-country.csv.gz "$base/dbip-country-lite-${prev}.csv.gz" \
      && echo "DB-IP table: ${prev} (fallback; ${DBIP_MONTH} not published)"; \
    fi

USER node

EXPOSE 4300
CMD ["node", "src/server.mjs"]
