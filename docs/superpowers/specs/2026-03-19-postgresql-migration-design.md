# PostgreSQL Migration Design

**Date:** 2026-03-19

## Goal

Replace the server's SQLite-backed persistence with PostgreSQL in a one-time cutover, while preserving all existing data and keeping the current product behavior unchanged for monitors, live boards, auth, sessions, audit logs, and the developer tools flows.

## Scope

This design covers:

- Runtime persistence switching from SQLite to PostgreSQL
- A one-time migration path from the existing SQLite database into PostgreSQL
- Application configuration changes needed to run against PostgreSQL
- Test strategy updates required by the storage backend change

This design does not cover:

- Kubernetes manifests or PostgreSQL deployment automation
- Large data-model redesigns
- ORM introduction
- Splitting the scheduler out of the API service

## Current State

The server currently uses `better-sqlite3` through a single storage implementation in `/home/monkey/superpowers/apitest/packages/server/src/domain/store.ts`.

That implementation is responsible for:

- schema initialization
- CRUD for monitors
- probe result persistence
- live board CRUD and board item persistence
- session storage
- audit log persistence
- dashboard aggregation

The application logic in `/home/monkey/superpowers/apitest/packages/server/src/app.ts` depends heavily on the store API shape, not on SQLite specifics. That is a good boundary and should be preserved.

## Recommended Approach

Adopt a one-time PostgreSQL cutover with a repository abstraction, not a direct in-place SQL rewrite and not an ORM migration.

### Why this approach

1. The application already depends on a store interface in practice, even though it is currently implemented as a concrete class.
2. A direct in-place rewrite of the existing SQLite implementation would create a large, high-risk diff with mixed concerns.
3. Introducing an ORM at the same time would turn a database switch into a broader architectural rewrite.
4. A dedicated migration script allows the runtime code and the migration code to remain independently testable.

## Target Architecture

### Runtime persistence

The server will run only against PostgreSQL.

The server will read one required environment variable:

- `API_MONITOR_DATABASE_URL`

This should be a standard PostgreSQL connection string.

SQLite will no longer be used by runtime application code after the migration is complete.

### Store shape

The code should keep the current store API surface as stable as possible. Internally, the implementation will become PostgreSQL-backed.

Recommended structure:

- `packages/server/src/domain/store.ts`
  - exported store interface and shared store-level errors/constants
- `packages/server/src/domain/postgres-store.ts`
  - PostgreSQL implementation of the store
- `packages/server/src/domain/store-factory.ts`
  - creates the runtime store from environment/config

If keeping everything in one file is temporarily simpler for the first pass, that is acceptable, but the implementation should still separate:

- SQL/schema bootstrap
- row mapping
- business-facing store methods

## PostgreSQL Schema Strategy

The PostgreSQL schema should mirror the current SQLite model closely to reduce migration risk.

### Tables to keep

- `monitors`
- `probe_results`
- `boards`
- `board_items`
- `board_probe_results`
- `users`
- `sessions`
- `audit_logs`

### Column strategy

Keep the existing logical shapes.

Examples:

- string IDs remain text UUID-like values
- JSON text columns may remain `TEXT` initially for compatibility, or become `JSONB` where low-risk
- timestamps should use `TIMESTAMPTZ` where practical

### Recommendation on JSON columns

For the first PostgreSQL cutover, keep the current serialized JSON fields as text-compatible values unless there is a clear benefit to changing them now.

These include fields such as:

- headers JSON
- expected status codes JSON
- assertion results JSON
- board item source JSON
- audit log details JSON

This keeps the migration simpler and reduces the chance of changing runtime behavior.

## Data Migration Design

Provide a dedicated one-time migration command.

Suggested command shape:

- `npm run migrate:sqlite-to-pg -w @apitest/server`

### Migration source and target

Inputs:

- SQLite file path
- PostgreSQL connection URL

Suggested env vars:

- `SQLITE_SOURCE_FILE`
- `API_MONITOR_DATABASE_URL`

### Migration behavior

The migration script should:

1. connect to the source SQLite database
2. connect to the target PostgreSQL database
3. create PostgreSQL schema if it does not yet exist
4. copy rows table by table in a deterministic order
5. preserve IDs and timestamps exactly
6. preserve current hashed passwords, sessions, and audit records
7. fail loudly on incompatible rows rather than silently dropping data

### Table order

Recommended migration order:

1. `users`
2. `sessions`
3. `monitors`
4. `probe_results`
5. `boards`
6. `board_items`
7. `board_probe_results`
8. `audit_logs`

This order follows foreign-key dependencies and minimizes rollback complexity.

### Idempotency expectation

The script does not need to support arbitrary repeated replays into a dirty target database.

Instead, it should support one of these explicit modes:

- target database must be empty
- or target tables are truncated first in a controlled migration environment

The safer first version is: target must be empty.

## Application Configuration

### New configuration contract

The server should require PostgreSQL configuration at startup.

Suggested values:

- `API_MONITOR_DATABASE_URL`
- optional pool sizing in the future if needed

### Deprecated behavior

The current `databaseFile`-style runtime behavior should be removed from production code after the cutover is complete.

For tests, a separate explicit test-database setup is preferable.

## Testing Strategy

The current tests rely heavily on temporary SQLite files. That will need to change.

### Recommended testing model

Use isolated PostgreSQL test databases or isolated schemas per test file.

Recommended practical path:

1. require a PostgreSQL test database URL
2. for each test suite, create a unique schema or database
3. run schema bootstrap into that isolated namespace
4. tear it down after tests

### Why not mock through the migration

The storage layer is too central. Mocking PostgreSQL here would hide the most important breakage points:

- SQL correctness
- transaction behavior
- row mapping correctness
- schema assumptions

### Priority test areas

The highest-risk flows that must remain covered are:

- login and session lifecycle
- monitor create/update/delete
- immediate probe after monitor creation
- scheduler persistence behavior
- live board create/update/delete and board item persistence
- audit logging
- developer-tools request logging and limits

## Error Handling Expectations

The cutover should preserve current application-facing behavior wherever possible.

That means:

- keep the same HTTP status codes
- keep the same error messages where practical
- keep duplicate-name and limit enforcement behavior unchanged

Database-level errors should be translated into the same domain errors the app already understands.

## Rollout Plan

### Pre-cutover

1. prepare PostgreSQL schema
2. run migration script from current SQLite database into PostgreSQL
3. run application against PostgreSQL in a verification environment
4. validate key counts and spot-check data integrity

### Cutover

1. stop old app instance
2. point app to PostgreSQL via `API_MONITOR_DATABASE_URL`
3. start new app instance
4. run health check and smoke tests

### Post-cutover verification

Check at minimum:

- login works for both users
- dashboard loads
- monitors list and details match expected data
- live boards and board items are present
- scheduler writes new probe results
- audit logs continue to append

## Risks

### 1. Test harness churn

The existing server test suite is SQLite-centric. Updating it will be a meaningful part of the work.

### 2. JSON/text compatibility drift

If serialized fields are changed from text to richer PostgreSQL types too early, subtle behavioral mismatches may appear.

### 3. Timestamp handling

SQLite and PostgreSQL differ in timestamp semantics. The implementation must normalize read/write behavior to preserve current ordering and display behavior.

### 4. Scheduler assumptions

The scheduler depends on persistence behavior being fast and predictable. PostgreSQL should be fine here, but row mapping and query ordering must stay consistent.

## Out of Scope Improvements

These are useful later, but should not be bundled into this cutover:

- replacing polling scans with more advanced scheduling structures
- separating API and scheduler services
- switching to an ORM
- redesigning JSON storage
- introducing migrations tooling such as Prisma Migrate or Drizzle Kit

## Recommendation Summary

Proceed with a one-time PostgreSQL cutover that:

- keeps the current product behavior unchanged
- replaces runtime SQLite with PostgreSQL only
- adds a dedicated SQLite-to-PostgreSQL migration script
- updates the server test harness to run against PostgreSQL-backed isolation
- avoids bundling unrelated refactors into the database switch

This is the lowest-risk path that still gives you a clean Kubernetes-ready backend architecture.
