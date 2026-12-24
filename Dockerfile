# Resolve and validate the same locked assets as npm run dev.
FROM node:24.18.0-bookworm-slim@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY experiments/browser-ocr/package*.json experiments/browser-ocr/
RUN npm ci --prefix experiments/browser-ocr --ignore-scripts --replace-registry-host=always --no-audit --no-fund
COPY experiments/browser-ocr/ experiments/browser-ocr/
RUN node --input-type=module -e "import {prepare} from './experiments/browser-ocr/phone/portable.mjs'; await prepare()"
COPY index.html tsconfig*.json vite.config.ts vitest.config.ts ./
COPY scripts/ scripts/
COPY src/ src/
COPY shared/ shared/
COPY public/ public/
RUN --network=none npm run build:local-ocr

COPY server/ server/
COPY backend/rules.mjs backend/
RUN --network=none npm run rules:build

FROM python:3.13-slim-bookworm
LABEL org.opencontainers.image.source="https://github.com/Y9Kii/shixu"
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SHIXU_DB=/data/shixu.sqlite
RUN apt-get update && apt-get install -y --no-install-recommends nginx wget && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir --only-binary=:all: -r backend/requirements.txt
COPY backend/*.py backend/
COPY --from=build /app/backend/food-index.sqlite backend/
COPY --from=build /app/backend/generated/ backend/generated/
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/entry.py ./
COPY LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/shixu/
COPY --from=build /app/.qa/package-app/dist/ /srv/shixu/
RUN install -d -o www-data -g www-data -m 700 /data
VOLUME ["/data"]
USER www-data
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=4s --start-period=10s --retries=5 CMD wget -q -O /dev/null http://127.0.0.1/api/ai-status || exit 1
ENTRYPOINT ["python","entry.py"]
