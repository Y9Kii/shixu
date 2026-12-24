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

FROM nginx:stable-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce
LABEL org.opencontainers.image.source="https://github.com/Y9Kii/shixu"
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/shixu/
COPY --from=build /app/.qa/package-app/dist/ /srv/shixu/
USER nginx
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
ENTRYPOINT ["nginx","-g","daemon off;"]
