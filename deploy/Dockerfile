FROM oven/bun:1.3.14 AS bun

FROM node:24-bookworm AS workspace
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

FROM workspace AS dependencies
RUN bun install --frozen-lockfile

FROM dependencies AS migrate
COPY --chown=node:node package.json ./
COPY --chown=node:node apps/api/package.json apps/api/package.json
COPY --chown=node:node apps/web/package.json apps/web/package.json
COPY --chown=node:node apps/api/prisma apps/api/prisma
COPY --chown=node:node apps/api/prisma.config.ts apps/api/prisma.config.ts
COPY --chown=node:node apps/api/src/database-url.ts apps/api/src/database-url.ts
USER node
CMD ["npm", "run", "db:migrate", "-w", "@vhouse/api"]

FROM dependencies AS api-build
COPY apps/api apps/api
RUN DATABASE_URL=postgresql://localhost:5432/vhouse bun run --cwd apps/api build

FROM dependencies AS web-build
COPY apps/web apps/web
# The public docs import the canonical skill release manifest at build time.
COPY skills/vhouse/manifest.json skills/vhouse/manifest.json
# Releases require green CI for this exact commit, which includes the type check. Repeating it here
# needs about 750 MB of extra memory on the production host.
ENV API_ORIGIN=http://api:4000 NEXT_TELEMETRY_DISABLED=1 VHOUSE_SKIP_TYPECHECK=1
# Winter decoration on the public site. Remove this line to turn it off (see apps/web/lib/season.ts).
ENV NEXT_PUBLIC_VHOUSE_SEASON=christmas
RUN bun run --cwd apps/web build

FROM workspace AS api-dependencies
RUN bun install --frozen-lockfile --production --filter @vhouse/api

FROM workspace AS web-dependencies
RUN bun install --frozen-lockfile --production --filter @vhouse/web

FROM node:24-bookworm-slim AS api
WORKDIR /app/apps/api
ENV NODE_ENV=production
COPY --from=api-dependencies /app/node_modules /app/node_modules
COPY --chown=node:node --from=api-build /app/apps/api/dist ./dist
USER node
CMD ["node", "dist/main.js"]

FROM node:24-bookworm-slim AS web
WORKDIR /app/apps/web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=web-dependencies /app/node_modules /app/node_modules
COPY --chown=node:node --from=web-build /app/apps/web/.next ./.next
COPY --chown=node:node --from=web-build /app/apps/web/public ./public
COPY --chown=node:node --from=web-build /app/apps/web/package.json ./package.json
COPY --chown=node:node --from=web-build /app/apps/web/next.config.ts ./next.config.ts
USER node
CMD ["node", "/app/node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0"]

FROM node:24-bookworm AS admin-build
WORKDIR /app/apps/admin
COPY apps/admin/package.json apps/admin/package-lock.json ./
RUN npm ci
COPY apps/admin ./
ENV VITE_BASE_PATH=/admin/
RUN npm run build

FROM caddy:2-alpine AS admin
COPY --from=admin-build /app/apps/admin/dist /srv/admin
RUN printf ':3002 {\n\troot * /srv/admin\n\tencode zstd gzip\n\t@assets path /assets/*\n\theader @assets Cache-Control "public, max-age=31536000, immutable"\n\ttry_files {path} /index.html\n\tfile_server\n}\n' > /etc/caddy/Caddyfile
