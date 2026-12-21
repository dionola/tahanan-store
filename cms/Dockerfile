# Payload CMS as a container (generic container image; the AWS Lambda image is deploy/aws/cms-lambda.Dockerfile).
# Build from the repo root: docker build -f cms/Dockerfile .
# Next.js standalone output: only the traced runtime files, no dev dependencies.
FROM node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS build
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

FROM node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f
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
