# Plain Python image + Lambda Web Adapter (the adapter runs uvicorn as a normal web server).
# The Lambda Python base image would treat CMD as a handler name, so it isn't used here.
# Multi-arch: the CDK stack builds it for arm64.
FROM public.ecr.aws/docker/library/python:3.12-slim AS requirements
# uv.lock is the only lock file. Export it to hashed pip requirements here, so uv stays out of the
# final image and Dependabot (uv ecosystem) has a single file to update.
COPY --from=ghcr.io/astral-sh/uv:0.10.12 /uv /usr/local/bin/uv
WORKDIR /lock
COPY pyproject.toml uv.lock ./
RUN uv export --locked --no-dev --no-emit-project --no-header --format requirements-txt -o requirements.txt -q

FROM public.ecr.aws/docker/library/python:3.12-slim

COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter

WORKDIR /var/task
# Locked, hash-checked install.
COPY --from=requirements /lock/requirements.txt ./
RUN pip install --no-cache-dir --require-hashes -r requirements.txt
COPY app ./app
# Amazon RDS CA for ap-southeast-1, so DATABASE_URL can use
# sslmode=verify-full&sslrootcert=/var/task/rds-ca.pem (ADR 0014).
ADD --chmod=444 https://truststore.pki.rds.amazonaws.com/ap-southeast-1/ap-southeast-1-bundle.pem /var/task/rds-ca.pem

ENV PORT=8080 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    AWS_LWA_PORT=8080 \
    AWS_LWA_READINESS_CHECK_PATH=/health \
    AWS_LWA_INVOKE_MODE=response_stream
USER 1000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
