# Payload CMS as a container (generic container image; the AWS Lambda image is deploy/aws/cms-lambda.Dockerfile).
# Build from the repo root: docker build -f cms/Dockerfile .
# Next.js standalone output: only the traced runtime files, no dev dependencies.
FROM node:22.22.1-bookworm-slim@sha256:4f77a690f2f8946ab16fe1e791a3ac0667ae1c3575c3e4d0d4589e9ed5bfaf3d AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY cms/package.json cms/
COPY client/package.json client/
COPY deploy/aws/package.json deploy/aws/
RUN pnpm install --frozen-lockfile --filter ./cms...
COPY cms cms
# NEXT_PUBLIC_* values are inlined into the admin bundle, so they're build arguments.
ARG NEXT_PUBLIC_SERVER_URL=http://localhost:3000
ARG CLIENT_URL=http://localhost:5173
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL \
    CLIENT_URL=$CLIENT_URL \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
# Placeholders for the build step only (not kept in any layer's env); no DB connection is made.
RUN PAYLOAD_SECRET=build-only-placeholder-0000000000000000 \
    CUSTOMER_SESSION_SECRET=build-only-placeholder-0000000000000000 \
    DATABASE_URL=postgres://build:build@127.0.0.1:5432/build \
    pnpm --dir cms build

FROM node:22.22.1-bookworm-slim@sha256:4f77a690f2f8946ab16fe1e791a3ac0667ae1c3575c3e4d0d4589e9ed5bfaf3d
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/cms/.next/standalone ./
COPY --from=build --chown=node:node /app/cms/.next/static ./cms/.next/static
# Media uploads land in /app/cms/media (mount a volume there, or use MEDIA_STORAGE=s3).
RUN mkdir -p cms/media && chown node:node cms/media
USER node
EXPOSE 3000
CMD ["node", "cms/server.js"]
