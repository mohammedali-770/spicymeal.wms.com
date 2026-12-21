# Rules for AI coding assistants (Claude and others)

Read this before every task in this repository. Two people (Mohammed and Ahmed) work here, each with an AI assistant.
These rules make every pull request (PR) ready to merge without breaking the live system. The human workflow is in
[CONTRIBUTING.md](CONTRIBUTING.md); this file adds what an assistant must check.

The app lives in `spicymeal-wms/`. Run every `npm` command from there.

## 1. Branch and PR

- Always start from the latest `main`: `git fetch origin main` and branch from `origin/main`.
- One task = one branch = one PR. Never push to `main`.
- Just before opening the PR, bring the branch up to date with `main` again (`git fetch origin main && git merge origin/main`,
  or rebase if the branch is only yours) and re-run the tests.
- Keep PRs small. Don't stack a PR on another PR's branch unless you were asked to.

## 2. Database: Postgres in production, SQLite for local

Production runs on **Supabase Postgres** (schema `wms`, role `wms_app`), deployed on **Vercel**. SQLite is only for running on
one computer (`npm start`). Every schema change must work on both:

- Change tables in `src/db.js` (new tables, or new columns through `LATE_COLUMNS`), then run
  `npm run pg:schema` and commit the regenerated `pg/schema.sql`. Never edit `pg/schema.sql` by hand.
- If a query needs a SQLite function Postgres lacks, add it to `pg/compat.sql` rather than writing SQLite-only SQL.
- No data loss: never drop or rename a column or table that live data uses. Add new ones instead.
- Never run SQL against the live Supabase database. Describe the change in the PR; Mohammed decides when it goes live.

## 3. Hosting: Vercel serverless

- No `setInterval`, timers, background workers or long-running jobs for production. Scheduled work goes into the existing
  `/api/cron/hourly` and `/api/cron/minute` handlers in `src/server.js`, which Supabase `pg_cron` calls with `CRON_SECRET`.
  (The timers already in `src/server.js` only run in single-computer mode; if you add a job there, add it to the cron handlers too.)
- No writing to local disk. Files and photos go through `src/filestore.js` (the `file_store` table on Postgres).
- See `deploy/VERCEL-SUPABASE.md` for how the hosted setup works.

## 4. Don't break existing features

- Before removing or changing anything, search for everything that uses it, including recent features: costing, lots and
  expiry, recipe versions, HR, clock-in, petty cash receipt photos, and the mobile app login at `/api/app/*`.
- Keep existing roles. Add new roles without renaming existing ones (for example `EMPLOYEE` and the HR roles already exist).

## 5. UI

- Follow the existing website design and components; look at a similar page and match it.
- Every new piece of text needs both English and Arabic.

## 6. Tests

- Add tests in `spicymeal-wms/test/` for new behaviour.
- Run `npm test` in `spicymeal-wms/` and make sure everything passes. The `test` check on the PR must be green.
- If the change touches the database, also run the tests on Postgres:
  `TEST_DATABASE_URL=postgresql://localhost/wms_test npm test` (setup in `deploy/VERCEL-SUPABASE.md`).

## 7. Docs

Update `spicymeal-wms/FEATURES.md` for any new or changed feature.

## 8. Never deploy

Don't run Vercel deploys or builds, and don't change Vercel or Supabase settings, environment variables or cron jobs.
Mohammed deploys only when he asks for it.

## 9. No secrets

Never commit `.env` files, keys, passwords or connection strings. `npm run secret-scan` and the `secret-scan` check look for them.

## 10. PR description

Fill in the PR template, and make sure it says:

- what changed and why
- database changes (new tables or columns, and whether `pg/schema.sql` was regenerated)
- how to test it (which page, which role)
- risks, and what existing features it touches
- screenshots for UI changes
