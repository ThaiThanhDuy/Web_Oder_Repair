FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# All dependencies, used only to build the app.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Database migration (compose service "migrate") and retention purge ("purge") image.
# It also runs the staff-admin bootstrap CLI.
FROM base AS migrator
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY drizzle ./drizzle
COPY scripts/migrate.mjs ./scripts/migrate.mjs
COPY scripts/purge.mjs scripts/purge-core.mjs ./scripts/
COPY scripts/staff-admin.mjs scripts/staff-admin-core.mjs scripts/staff-names.mjs scripts/tty-input.mjs scripts/admin-password-core.mjs scripts/purge-core.mjs ./scripts/
USER node
CMD ["node", "scripts/migrate.mjs"]

# Keep this stage last: it is the default build target.
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
