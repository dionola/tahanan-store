# Payload CMS on Lambda: the same standalone Next.js build as cms/Dockerfile, behind the Lambda Web Adapter.
# Build from the repo root: docker build -f deploy/aws/cms-lambda.Dockerfile .
FROM node:22.22.1-bookworm-slim@sha256:4f77a690f2f8946ab16fe1e791a3ac0667ae1c3575c3e4d0d4589e9ed5bfaf3d AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY cms/package.json cms/
COPY client/package.json client/
COPY deploy/aws/package.json deploy/aws/
RUN pnpm install --frozen-lockfile --filter ./cms...
COPY cms cms
ARG NEXT_PUBLIC_SERVER_URL=http://localhost:3000
ARG CLIENT_URL=http://localhost:5173
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL CLIENT_URL=$CLIENT_URL NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
RUN PAYLOAD_SECRET=build-only-placeholder-0000000000000000 \
    CUSTOMER_SESSION_SECRET=build-only-placeholder-0000000000000000 \
    DATABASE_URL=postgres://build:build@127.0.0.1:5432/build \
    pnpm --dir cms build

FROM node:22.22.1-bookworm-slim@sha256:4f77a690f2f8946ab16fe1e791a3ac0667ae1c3575c3e4d0d4589e9ed5bfaf3d
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 AWS_LWA_PORT=3000 \
    AWS_LWA_READINESS_CHECK_PATH=/api/health DATABASE_SSL_CA_FILE=/app/rds-ca.pem
COPY --from=build /app/cms/.next/standalone ./
COPY --from=build /app/cms/.next/static ./cms/.next/static
ADD --chmod=444 https://truststore.pki.rds.amazonaws.com/ap-southeast-1/ap-southeast-1-bundle.pem /app/rds-ca.pem
USER node
CMD ["node", "cms/server.js"]
