-- Run as the schema owner in Aiven, database total_informes.
-- Replace APP_ROLE with the actual restricted service role, quoted if needed.
-- Do not grant CREATE on the schema to the web application.
BEGIN;
CREATE TABLE IF NOT EXISTS informes.auth_sessions (
 token_hash TEXT PRIMARY KEY, expires BIGINT NOT NULL, idle_until BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS informes.auth_limits (
 scope TEXT PRIMARY KEY, window_start BIGINT NOT NULL, attempts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS informes.auth_totp (
 account TEXT PRIMARY KEY, last_step BIGINT NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON informes.auth_sessions, informes.auth_limits, informes.auth_totp TO "APP_ROLE";
COMMIT;
