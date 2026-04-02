# Latency Threshold Alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a configurable monitor response-time warning threshold so operators can distinguish slow-but-available endpoints from fully healthy endpoints.

**Architecture:** Extend the monitor definition with an optional latency warning threshold, persist it in PostgreSQL, and update metric/status derivation so successful probes above the threshold surface as `warning`. Expose the setting in the monitor form and monitor detail page without changing existing failure semantics.

**Tech Stack:** Node.js, Express, PostgreSQL, React, Ant Design, Vitest

---

### Task 1: Add failing backend tests for latency threshold behavior

**Files:**
- Modify: `packages/server/tests/probe-runner.test.ts`
- Modify: `packages/server/tests/postgres-store.test.ts`

- [ ] Add a probe-runner test that expects a successful HTTP probe over the configured threshold to return a warning signal in its payload.
- [ ] Add a store-level test that persists and reloads the threshold field for HTTP monitors.
- [ ] Run the targeted backend tests and confirm they fail for the missing field/behavior.

### Task 2: Persist threshold in the monitor model and schema

**Files:**
- Modify: `packages/server/src/domain/types.ts`
- Modify: `packages/server/src/domain/postgres-schema.ts`
- Modify: `packages/server/src/domain/store.ts`
- Modify: `packages/server/src/app.ts`

- [ ] Add an optional `latencyWarningThresholdMs` field to HTTP monitor definitions and public monitor detail/summary payloads.
- [ ] Add a PostgreSQL column and migration guard for the threshold field.
- [ ] Update monitor create/update/read paths to store and return the threshold.
- [ ] Extend request validation schemas to accept the new field for HTTP monitors only.

### Task 3: Derive warning status from the latency threshold

**Files:**
- Modify: `packages/server/src/domain/probe-runner.ts`
- Modify: `packages/server/src/domain/metrics.ts`

- [ ] Add warning metadata to probe execution results for successful probes exceeding the configured threshold.
- [ ] Update metrics aggregation to surface `displayStatus="warning"` when the latest successful result breaches the threshold, while preserving the existing recent-failure warning behavior.
- [ ] Re-run targeted backend tests and confirm they pass.

### Task 4: Add the threshold to the monitor UI

**Files:**
- Modify: `packages/web/src/types/monitors.ts`
- Modify: `packages/web/src/components/monitor-form.tsx`
- Modify: `packages/web/src/components/monitor-form.test.tsx`
- Modify: `packages/web/src/pages/monitor-detail-page.tsx`

- [ ] Add an optional threshold field to the shared front-end monitor types.
- [ ] Render a numeric input for HTTP monitors in the monitor form and submit it as part of create/update payloads.
- [ ] Show the threshold in the monitor detail page when configured.
- [ ] Add/update frontend tests for form submission and rendering.

### Task 5: Build and deploy the development environment

**Files:**
- No code changes required beyond previous tasks

- [ ] Run the targeted frontend and backend tests.
- [ ] Run `npm run build -w @apitest/server` and `npm run build -w @apitest/web`.
- [ ] Rebuild and restart the development environment with Docker.
- [ ] Verify health endpoints and spot-check the new field through the UI or API.
