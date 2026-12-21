-- Run once after the Data stack is up, as the generated admin user (ADR 0014):
--   psql "$ADMIN_URL" -v cms_password="$CMS_DB_PASSWORD" -v agent_password="$AGENT_DB_PASSWORD" -f sql/roles.sql
-- The admin password stays in the RDS-managed secret and is not used by the apps.
\set ON_ERROR_STOP on

-- Extensions need rds_superuser; migrations then find them already installed.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CMS: owns the app schemas and runs migrations (`payload migrate`).
CREATE ROLE tahanan_cms LOGIN PASSWORD :'cms_password';
GRANT CONNECT, CREATE ON DATABASE phcommerce TO tahanan_cms;
ALTER SCHEMA public OWNER TO tahanan_cms;

-- Agent: only its own schema (memory, rate limits, budget, flags). It reaches shop data
-- through the CMS API, never directly.
CREATE ROLE tahanan_agent LOGIN PASSWORD :'agent_password';
GRANT CONNECT, CREATE ON DATABASE phcommerce TO tahanan_agent; -- CREATE: the app runs CREATE SCHEMA IF NOT EXISTS at start
GRANT tahanan_agent TO CURRENT_USER WITH SET TRUE; -- PG16+: the admin must be able to SET ROLE to own the schema
CREATE SCHEMA IF NOT EXISTS agent AUTHORIZATION tahanan_agent;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

-- Connections that sit idle keep Aurora awake; the server closes them after 5 minutes
-- (also set in the parameter group).
ALTER ROLE tahanan_cms SET idle_session_timeout = '5min';
ALTER ROLE tahanan_agent SET idle_session_timeout = '5min';
