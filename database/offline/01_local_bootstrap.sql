-- LUCID_Lite | Offline Local PostgreSQL 17.12 Bootstrap
-- CHI CHAY TREN DATABASE CUC BO RIENG (127.0.0.1:5433 / lucid_lite_offline).
-- KHONG CHAY TREN SUPABASE HOAC lucid_uat.
-- Tao 2 role mo phong anon/authenticated (NOLOGIN) de 02_tables..09_permissions
-- chay nguyen ban khong sua mot dong nao, va tao du 6 schema nghiep vu.

BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN NOINHERIT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN NOINHERIT;
    END IF;
END;
$$;

CREATE SCHEMA IF NOT EXISTS accounts;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS warehouse;
CREATE SCHEMA IF NOT EXISTS marketing;
CREATE SCHEMA IF NOT EXISTS sales;
CREATE SCHEMA IF NOT EXISTS reporting;

COMMIT;
