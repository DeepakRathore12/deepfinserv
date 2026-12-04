# syntax=docker/dockerfile:1.7
FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS build
# NEXT_PUBLIC_* values are compiled into the browser bundle, so they must be set at build time.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_GTM_ID
ARG NEXT_PUBLIC_GA4_ID
ARG NEXT_PUBLIC_GSC_VERIFICATION
ARG NEXT_PUBLIC_ALLOW_INDEXING=false
# Public company identity and contact details (optional). Empty means "not configured": the site hides the
# field and shows its callback / grievance-form fallback. These end up in the browser bundle, so they must
# never hold secrets. Parsed and validated in apps/frontend/src/lib/site.ts.
ARG NEXT_PUBLIC_LEGAL_ENTITY_NAME=
ARG NEXT_PUBLIC_CONTACT_PERSON=
ARG NEXT_PUBLIC_CONTACT_ADDRESS=
ARG NEXT_PUBLIC_CONTACT_PHONE=
ARG NEXT_PUBLIC_CONTACT_WHATSAPP=
ARG NEXT_PUBLIC_CONTACT_EMAIL=
ARG NEXT_PUBLIC_BUSINESS_HOURS=
ARG NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME=
ARG NEXT_PUBLIC_GRIEVANCE_EMAIL=
# Where the server-side pages reach the API. Also baked into Next's route table.
ARG API_INTERNAL_URL=http://api:4000/api/v1
ENV NEXT_TELEMETRY_DISABLED=1
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/frontend/package.json apps/frontend/
RUN pnpm install --frozen-lockfile --filter @dk/frontend...
COPY packages/shared packages/shared
COPY apps/frontend apps/frontend
RUN pnpm --filter @dk/frontend build

FROM node:22-bookworm-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/frontend/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/frontend/.next/static ./apps/frontend/.next/static
COPY --from=build --chown=node:node /repo/apps/frontend/public ./apps/frontend/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/frontend/server.js"]
