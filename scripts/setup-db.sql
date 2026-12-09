-- One-time local database setup. Run as a PostgreSQL superuser, e.g.
--   sudo -u postgres psql -f scripts/setup-db.sql
-- Change the passwords for anything other than local development.

-- Owner: owns the tables, runs migrations, login and Super Admin work (bypasses RLS).
CREATE ROLE sms_owner LOGIN PASSWORD 'sms_owner_pw';
-- App: every school-scoped request runs as this role, so RLS policies apply.
-- (Migration 0001 also creates it NOLOGIN if missing; here we give it a password.)
CREATE ROLE sms_app LOGIN PASSWORD 'sms_app_pw' NOSUPERUSER NOBYPASSRLS;

CREATE DATABASE sms OWNER sms_owner;
CREATE DATABASE sms_test OWNER sms_owner;
