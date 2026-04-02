# PostgreSQL Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the server's SQLite runtime storage with PostgreSQL, keep the current API behavior intact, and make local development run against PostgreSQL first.

**Architecture:** Keep the current store API stable while swapping the persistence implementation behind it. Add a PostgreSQL-backed store, wire the server to `API_MONITOR_DATABASE_URL`, and convert the server test harness from temp SQLite files to isolated PostgreSQL schemas. Because this is currently a development-environment cutover, local SQLite data preservation is optional and should not block the runtime switch.

**Tech Stack:** Node.js 20, TypeScript, Express, PostgreSQL, `pg`, Vitest

---

## File Structure

### Runtime and storage
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/app.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/domain/store.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/src/domain/postgres-store.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/src/domain/store-factory.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/src/domain/postgres-schema.ts`

### Configuration and tooling
- Modify: `/home/monkey/superpowers/apitest/packages/server/package.json`
- Modify: `/home/monkey/superpowers/apitest/.env.example`
- Create: `/home/monkey/superpowers/apitest/packages/server/src/scripts/migrate-sqlite-to-pg.ts`

### Tests
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/metrics.test.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/probe-runner.test.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/tests/helpers/postgres-test-db.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`

### Documentation
- Modify: `/home/monkey/superpowers/apitest/docs/superpowers/specs/2026-03-19-postgresql-migration-design.md`

---

### Task 1: Add PostgreSQL dependencies and configuration contract

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/package.json`
- Modify: `/home/monkey/superpowers/apitest/.env.example`

- [ ] **Step 1: Write the failing expectation into package metadata**

Confirm the server package currently lacks PostgreSQL runtime support and the root env example lacks a PostgreSQL URL.

Run: `cat /home/monkey/superpowers/apitest/packages/server/package.json && cat /home/monkey/superpowers/apitest/.env.example`
Expected: no `pg` dependency and no `API_MONITOR_DATABASE_URL`

- [ ] **Step 2: Add PostgreSQL runtime dependency**

Update `/home/monkey/superpowers/apitest/packages/server/package.json` to include:

```json
{
  "dependencies": {
    "pg": "^8.14.0"
  }
}
```

Only add the PostgreSQL dependency; do not introduce an ORM.

- [ ] **Step 3: Add PostgreSQL environment variable documentation**

Update `/home/monkey/superpowers/apitest/.env.example` to include:

```dotenv
API_MONITOR_DATABASE_URL=postgres://postgres:postgres@localhost:5432/apitest
```

Keep existing variables intact.

- [ ] **Step 4: Install dependencies and verify package lock changes**

Run: `npm install`
Expected: `package-lock.json` updated with `pg`

- [ ] **Step 5: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/package.json /home/monkey/superpowers/apitest/package-lock.json /home/monkey/superpowers/apitest/.env.example
git commit -m "chore: add postgresql runtime dependency"
```

### Task 2: Extract PostgreSQL schema bootstrap

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/server/src/domain/postgres-schema.ts`
- Test: `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`

- [ ] **Step 1: Write the failing schema bootstrap test**

Create a PostgreSQL-focused test that:
- opens an isolated test schema/database
- runs schema bootstrap
- verifies required tables exist

Example assertion shape:

```ts
expect(tableNames).toEqual(
  expect.arrayContaining([
    "monitors",
    "probe_results",
    "boards",
    "board_items",
    "board_probe_results",
    "users",
    "sessions",
    "audit_logs"
  ])
);
```

- [ ] **Step 2: Add PostgreSQL schema bootstrap module**

Create `/home/monkey/superpowers/apitest/packages/server/src/domain/postgres-schema.ts` exporting a function such as:

```ts
export async function ensurePostgresSchema(client: PoolClient | Pool): Promise<void>
```

It should create the tables needed by the current model and keep naming close to the current SQLite schema.

- [ ] **Step 3: Run the schema test**

Run: `npm run test -w @apitest/server -- tests/postgres-store.test.ts`
Expected: PASS for table bootstrap test

- [ ] **Step 4: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/domain/postgres-schema.ts /home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts
git commit -m "feat: add postgres schema bootstrap"
```

### Task 3: Add isolated PostgreSQL test harness

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/server/tests/helpers/postgres-test-db.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`

- [ ] **Step 1: Write the failing helper usage test**

In `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`, add a test that expects a helper to create an isolated namespace and clean it afterward.

- [ ] **Step 2: Implement helper**

Create `/home/monkey/superpowers/apitest/packages/server/tests/helpers/postgres-test-db.ts` with utilities to:
- read `API_MONITOR_DATABASE_URL`
- create a unique schema name per test suite
- set `search_path`
- invoke schema bootstrap
- dispose the schema after tests

- [ ] **Step 3: Run focused test**

Run: `npm run test -w @apitest/server -- tests/postgres-store.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/tests/helpers/postgres-test-db.ts /home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts
git commit -m "test: add isolated postgres test harness"
```

### Task 4: Implement PostgreSQL-backed store

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/domain/store.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/src/domain/postgres-store.ts`
- Test: `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`

- [ ] **Step 1: Write failing store behavior tests**

In `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`, cover:
- create/list/get monitor
- create/list/get board
- add/remove board item
- create session and read user by session id
- insert/list audit logs

- [ ] **Step 2: Move shared store contracts and helpers into `store.ts`**

Keep in `/home/monkey/superpowers/apitest/packages/server/src/domain/store.ts` only:
- exported constants and domain errors
- store-facing type helpers if needed
- interface or abstract contract definition if introduced

Do not leave SQLite-specific code there once cutover is complete.

- [ ] **Step 3: Create PostgreSQL store implementation**

Add `/home/monkey/superpowers/apitest/packages/server/src/domain/postgres-store.ts` implementing the current store behavior against PostgreSQL using `pg`.

Preserve the current method surface used by `/home/monkey/superpowers/apitest/packages/server/src/app.ts`, including:
- monitor CRUD
- dashboard aggregation
- board CRUD
- board item CRUD
- board summary aggregation
- sessions
- audit logs

- [ ] **Step 4: Seed development defaults in PostgreSQL bootstrap**

Preserve the current seeded users and starter monitor behavior for local development, but ensure seeding is idempotent.

- [ ] **Step 5: Run store tests**

Run: `npm run test -w @apitest/server -- tests/postgres-store.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/domain/store.ts /home/monkey/superpowers/apitest/packages/server/src/domain/postgres-store.ts /home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts
git commit -m "feat: implement postgres-backed store"
```

### Task 5: Wire runtime app to PostgreSQL store factory

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/server/src/domain/store-factory.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/app.ts`

- [ ] **Step 1: Write the failing runtime configuration test**

Add a test in `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts` that verifies app startup requires or uses `API_MONITOR_DATABASE_URL` when auth and routing are initialized.

- [ ] **Step 2: Add store factory**

Create `/home/monkey/superpowers/apitest/packages/server/src/domain/store-factory.ts` that:
- reads `API_MONITOR_DATABASE_URL`
- creates the PostgreSQL pool/store
- initializes schema

- [ ] **Step 3: Replace direct SQLite store construction in app**

Update `/home/monkey/superpowers/apitest/packages/server/src/app.ts` so the app gets its store from the PostgreSQL factory instead of constructing a SQLite-backed store directly.

- [ ] **Step 4: Run focused app tests**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: PASS or focused failures only in tests still using SQLite assumptions

- [ ] **Step 5: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/domain/store-factory.ts /home/monkey/superpowers/apitest/packages/server/src/app.ts /home/monkey/superpowers/apitest/packages/server/tests/app.test.ts
git commit -m "feat: wire server runtime to postgres"
```

### Task 6: Convert server test suites from SQLite files to PostgreSQL isolation

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/metrics.test.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/probe-runner.test.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`

- [ ] **Step 1: Replace temp SQLite database usage in tests**

Update test setup so suites use the PostgreSQL test helper rather than `mkdtempSync(...sqlite...)` patterns.

- [ ] **Step 2: Keep tests behaviorally identical**

Do not weaken existing assertions. Keep current auth, board, scheduler, security, and audit expectations.

- [ ] **Step 3: Run full server test suite**

Run: `npm run test -w @apitest/server`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/tests/app.test.ts /home/monkey/superpowers/apitest/packages/server/tests/metrics.test.ts /home/monkey/superpowers/apitest/packages/server/tests/probe-runner.test.ts /home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts
git commit -m "test: move server suites to postgres isolation"
```

### Task 7: Add optional SQLite-to-PostgreSQL migration script

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/server/src/scripts/migrate-sqlite-to-pg.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/package.json`
- Test: `/home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts`

- [ ] **Step 1: Write the failing migration smoke test**

Add a targeted test that seeds a small SQLite source and verifies rows arrive in PostgreSQL with preserved IDs.

- [ ] **Step 2: Implement migration script**

Create `/home/monkey/superpowers/apitest/packages/server/src/scripts/migrate-sqlite-to-pg.ts` that:
- reads `SQLITE_SOURCE_FILE`
- reads `API_MONITOR_DATABASE_URL`
- boots the PostgreSQL schema
- copies rows table by table in dependency order

Because this is a development-first cutover, the migration script should be treated as optional utility, not as a blocker for runtime delivery.

- [ ] **Step 3: Add npm script**

Add to `/home/monkey/superpowers/apitest/packages/server/package.json`:

```json
{
  "scripts": {
    "migrate:sqlite-to-pg": "node --import tsx/esm src/scripts/migrate-sqlite-to-pg.ts"
  }
}
```

- [ ] **Step 4: Run focused migration test**

Run: `npm run test -w @apitest/server -- tests/postgres-store.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/scripts/migrate-sqlite-to-pg.ts /home/monkey/superpowers/apitest/packages/server/package.json /home/monkey/superpowers/apitest/packages/server/tests/postgres-store.test.ts
git commit -m "feat: add sqlite to postgres migration utility"
```

### Task 8: Update startup and development documentation assumptions

**Files:**
- Modify: `/home/monkey/superpowers/apitest/docs/superpowers/specs/2026-03-19-postgresql-migration-design.md`
- Modify: `/home/monkey/superpowers/apitest/.env.example`

- [ ] **Step 1: Document development-first cutover behavior**

Update the spec to note that local SQLite data preservation is not required for the immediate development cutover, even though a migration utility exists.

- [ ] **Step 2: Confirm env docs are sufficient**

Ensure `.env.example` clearly documents the required PostgreSQL URL and any migration env vars.

- [ ] **Step 3: Run build verification**

Run:
- `npm run build -w @apitest/server`
- `npm run test -w @apitest/server`

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add /home/monkey/superpowers/apitest/docs/superpowers/specs/2026-03-19-postgresql-migration-design.md /home/monkey/superpowers/apitest/.env.example
git commit -m "docs: document postgres development cutover"
```

### Task 9: Final verification

**Files:**
- Modify: none expected

- [ ] **Step 1: Run full server verification**

Run:
- `npm run test -w @apitest/server`
- `npm run build -w @apitest/server`

Expected: PASS

- [ ] **Step 2: Run smoke verification against a live PostgreSQL database**

Start the server with `API_MONITOR_DATABASE_URL` set, then verify:

```bash
curl http://localhost:4000/health
curl -X POST http://localhost:4000/api/auth/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"123456"}'
```

Expected:
- health returns `200`
- login returns `200`

- [ ] **Step 3: Commit final fixes if needed**

```bash
git add -A
git commit -m "chore: finalize postgres cutover"
```
