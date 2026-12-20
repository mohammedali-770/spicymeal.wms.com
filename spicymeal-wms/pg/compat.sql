-- SQLite functions and behaviour the app's queries rely on, recreated in Postgres.
-- Applied once, before schema.sql. Safe to run again.
CREATE EXTENSION IF NOT EXISTS citext;

-- ORDER BY x COLLATE NOCASE and a = ? COLLATE NOCASE: case-insensitive, like SQLite's NOCASE
DO $$ BEGIN
  CREATE COLLATION nocase (provider = icu, locale = 'und-u-ks-level2', deterministic = false);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- julianday('2026-12-18T10:00:00Z') → days since the Julian epoch, as a fraction
CREATE OR REPLACE FUNCTION julianday(t text) RETURNS double precision LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN t IS NULL OR t = '' THEN NULL
    ELSE extract(epoch FROM (CASE WHEN t ~ '(Z|[+-]\d\d:?\d\d)$' THEN t::timestamptz ELSE (t::timestamp AT TIME ZONE 'UTC') END)) / 86400.0 + 2440587.5 END
$$;

-- strftime(format, value): the formats the app uses (%w weekday 0=Sunday, %Y %m %d %H %M %S %j)
CREATE OR REPLACE FUNCTION strftime(fmt text, t text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE ts timestamp; out text := fmt;
BEGIN
  IF t IS NULL OR t = '' THEN RETURN NULL; END IF;
  ts := CASE WHEN t ~ '(Z|[+-]\d\d:?\d\d)$' THEN (t::timestamptz AT TIME ZONE 'UTC') ELSE t::timestamp END;
  out := replace(out, '%w', extract(dow FROM ts)::int::text);
  out := replace(out, '%Y', to_char(ts, 'YYYY'));
  out := replace(out, '%m', to_char(ts, 'MM'));
  out := replace(out, '%d', to_char(ts, 'DD'));
  out := replace(out, '%H', to_char(ts, 'HH24'));
  out := replace(out, '%M', to_char(ts, 'MI'));
  out := replace(out, '%S', to_char(ts, 'SS'));
  out := replace(out, '%j', to_char(ts, 'DDD'));
  RETURN out;
END $$;

-- round(x, digits) for double precision values (Postgres only has it for numeric)
CREATE OR REPLACE FUNCTION round(x double precision, d integer) RETURNS double precision LANGUAGE sql IMMUTABLE AS $$
  SELECT round(x::numeric, d)::double precision
$$;

-- triggers that keep records append-only: RAISE(ABORT, message)
CREATE OR REPLACE FUNCTION wms_refuse() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '%', TG_ARGV[0]; END $$;

-- SUM of whole numbers stays a whole number (Postgres would give a decimal, and x/2 would then keep a fraction)
CREATE OR REPLACE FUNCTION xsum_int(s bigint, v integer) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN v IS NULL THEN s ELSE COALESCE(s, 0) + v END $$;
DO $$ BEGIN
  CREATE AGGREGATE xsum(integer) (sfunc = xsum_int, stype = bigint);
EXCEPTION WHEN duplicate_function THEN NULL; END $$;
DO $$ BEGIN
  CREATE AGGREGATE xsum(bigint) (sfunc = int8pl, stype = bigint);
EXCEPTION WHEN duplicate_function THEN NULL; END $$;
DO $$ BEGIN
  CREATE AGGREGATE xsum(double precision) (sfunc = float8pl, stype = double precision);
EXCEPTION WHEN duplicate_function THEN NULL; END $$;
DO $$ BEGIN
  CREATE AGGREGATE xsum(numeric) (sfunc = numeric_add, stype = numeric);
EXCEPTION WHEN duplicate_function THEN NULL; END $$;

-- After rows were added with their own id (the warehouse and factory are always 1 and 2), new rows continue after the largest id.
CREATE OR REPLACE FUNCTION wms_fix_ids() RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; m bigint;
BEGIN
  FOR r IN SELECT c.table_name, pg_get_serial_sequence(quote_ident(c.table_schema) || '.' || quote_ident(c.table_name), 'id') AS seq
           FROM information_schema.columns c
           WHERE c.table_schema = current_schema() AND c.column_name = 'id' AND c.is_identity = 'YES' LOOP
    EXECUTE format('SELECT max(id) FROM %I', r.table_name) INTO m;
    IF m IS NOT NULL THEN PERFORM setval(r.seq, m); END IF;
  END LOOP;
END $$;

-- date(value, modifiers...) as in SQLite: 'YYYY-MM-DD' after applying '+3 hours', '-14 days', 'start of month', ...
CREATE OR REPLACE FUNCTION wms_apply_mods(t text, mods text[]) RETURNS timestamp LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE ts timestamp; m text; p text[];
BEGIN
  IF t IS NULL OR t = '' THEN RETURN NULL; END IF;
  ts := CASE WHEN t ~ '(Z|[+-]\d\d:?\d\d)$' THEN (t::timestamptz AT TIME ZONE 'UTC') ELSE t::timestamp END;
  FOREACH m IN ARRAY coalesce(mods, '{}'::text[]) LOOP
    IF m IS NULL THEN RETURN NULL; END IF;
    m := lower(trim(m));
    p := regexp_match(m, '^([+-]?\d+(?:\.\d+)?)\s*(second|minute|hour|day|month|year)s?$');
    IF p IS NOT NULL THEN ts := ts + (p[1] || ' ' || p[2])::interval;
    ELSIF m = 'start of month' THEN ts := date_trunc('month', ts);
    ELSIF m = 'start of year' THEN ts := date_trunc('year', ts);
    ELSIF m = 'start of day' THEN ts := date_trunc('day', ts);
    ELSIF m ~ '^weekday [0-6]$' THEN ts := ts + (((substr(m, 9)::int - extract(dow FROM ts)::int) + 7) % 7) * interval '1 day';
    ELSE RAISE EXCEPTION 'date modifier not supported: %', m; END IF;
  END LOOP;
  RETURN ts;
END $$;
CREATE OR REPLACE FUNCTION date(t text, VARIADIC mods text[]) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT to_char(wms_apply_mods(t, mods), 'YYYY-MM-DD') $$;
CREATE OR REPLACE FUNCTION date(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT to_char(wms_apply_mods(t, NULL), 'YYYY-MM-DD') $$;

-- total_changes(): a number that moves whenever any table is written (the books use it to skip work when nothing changed)
CREATE OR REPLACE FUNCTION total_changes() RETURNS bigint LANGUAGE plpgsql AS $$ BEGIN RETURN (SELECT last_value FROM wms_changes); END $$;
CREATE OR REPLACE FUNCTION wms_count_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM nextval(quote_ident(TG_TABLE_SCHEMA) || '.wms_changes'); RETURN NULL; END $$;

-- SUM(condition) counts the rows where it holds, as in SQLite
CREATE OR REPLACE FUNCTION xsum_bool(s bigint, v boolean) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN v IS NULL THEN s ELSE COALESCE(s, 0) + v::int END $$;
DO $$ BEGIN
  CREATE AGGREGATE xsum(boolean) (sfunc = xsum_bool, stype = bigint);
EXCEPTION WHEN duplicate_function THEN NULL; END $$;

-- printf('%02d', n): whole numbers with leading zeros (the only use)
CREATE OR REPLACE FUNCTION printf(fmt text, v bigint) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE m text[];
BEGIN
  m := regexp_match(fmt, '%0?(\d*)d');
  IF m IS NULL THEN RETURN fmt; END IF;
  RETURN regexp_replace(fmt, '%0?\d*d', CASE WHEN m[1] = '' THEN v::text ELSE lpad(v::text, m[1]::int, '0') END);
END $$;
