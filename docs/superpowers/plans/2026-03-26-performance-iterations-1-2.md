# Performance Iterations 1-2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce scheduler fan-out pressure, make database pool behavior configurable, separate health probes, and tighten database retention/index behavior for the API monitoring platform.

**Architecture:** Add bounded scheduler dispatch and explicit runtime configuration in the server layer, then align Kubernetes probes/resources and schema/query performance with the actual workload. Keep the current single-service architecture; do not introduce Redis, queues, or service splits in this iteration.

**Tech Stack:** Node.js, Express, PostgreSQL (`pg`), Vitest, Kubernetes YAML, Docker

---

### Task 1: Add failing tests for scheduler concurrency and health endpoints

**Files:**
- Create: `packages/server/tests/probe-scheduler.test.ts`
- Modify: `packages/server/tests/app.test.ts`

- [ ] **Step 1: Write the failing scheduler concurrency tests**
- [ ] **Step 2: Run `npm run test -w @apitest/server -- tests/probe-scheduler.test.ts` and verify failure**
- [ ] **Step 3: Write failing app health endpoint tests for `/health/live` and `/health/ready`**
- [ ] **Step 4: Run `npm run test -w @apitest/server -- tests/app.test.ts -t "health"` and verify failure**

### Task 2: Add failing tests for pool configuration and schema/index behavior

**Files:**
- Modify: `packages/server/tests/postgres-store.test.ts`
- Modify: `packages/server/tests/helpers/postgres-test-db.ts` (only if needed for assertions)

- [ ] **Step 1: Write failing tests that expect configurable pool sizing/timeouts**
- [ ] **Step 2: Write failing tests that expect probe result indexes to exist**
- [ ] **Step 3: Run `npm run test -w @apitest/server -- tests/postgres-store.test.ts` and verify failure**

### Task 3: Implement server-side runtime performance changes

**Files:**
- Modify: `packages/server/src/domain/probe-scheduler.ts`
- Modify: `packages/server/src/domain/store.ts`
- Modify: `packages/server/src/domain/postgres-schema.ts`
- Modify: `packages/server/src/app.ts`

- [ ] **Step 1: Add scheduler concurrency options with conservative defaults**
- [ ] **Step 2: Replace full due-item fan-out with bounded batch dispatch**
- [ ] **Step 3: Add pool configuration helpers and wire env-driven `pg` options**
- [ ] **Step 4: Add `/health/live` and `/health/ready` endpoints while keeping `/health` backward-compatible**
- [ ] **Step 5: Add probe result indexes and ensure retention helpers remain explicit and observable**
- [ ] **Step 6: Run targeted server tests until green**

### Task 4: Update Kubernetes manifests and observability payloads

**Files:**
- Modify: `k8s/api-deployment.yaml`
- Modify: `packages/server/src/domain/probe-scheduler.ts`
- Modify: `packages/server/src/app.ts` (if snapshot fields need exposure)

- [ ] **Step 1: Update API deployment resources and health probe paths**
- [ ] **Step 2: Surface scheduler concurrency in system health snapshot if useful**
- [ ] **Step 3: Run targeted tests for affected APIs**

### Task 5: Verify and publish

**Files:**
- Modify: `README.md` or `docs/k8s-deployment-guide.md` if config knobs change materially

- [ ] **Step 1: Run targeted server tests**
- [ ] **Step 2: Run full builds for server and web**
- [ ] **Step 3: Rebuild/publish dev Docker images**
- [ ] **Step 4: Hit local health endpoints and confirm expected responses**
