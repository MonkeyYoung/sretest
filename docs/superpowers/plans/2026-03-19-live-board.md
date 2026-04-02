# Live Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a persistent real-time board for upgrade windows that can mix existing monitors with board-only ad hoc HTTP/TCP checks and render circular health cards with countdown ring progress.

**Architecture:** Add a new board domain on the server with `boards`, `board_items`, and `board_probe_results` tables plus APIs for board CRUD, item management, and board detail reads. Reuse existing monitor metrics for referenced monitor items, add scheduler support for board-only ad hoc probes, and render a dedicated React page that computes countdown ring progress from `lastStartedAt + intervalSeconds` instead of relying on CSS-only animation timing.

**Tech Stack:** Express, better-sqlite3, React, TypeScript, Ant Design, Tailwind CSS, existing polling hooks and monitor probe scheduler.

---

### Task 1: Define board domain types and storage

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/domain/types.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/domain/store.ts`
- Test: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`

- [ ] **Step 1: Write the failing storage test**

Add a server test that creates a board, adds one existing-monitor item and one ad hoc TCP item, then fetches board detail and expects both items to be present with persisted metadata.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: FAIL because board tables and board storage methods do not exist.

- [ ] **Step 3: Add minimal domain types**

Define focused types for:
- `BoardDefinition`
- `BoardItemDefinition`
- `BoardItemSource`
- `BoardDetail`
- `BoardProbeResult`

Keep referenced monitor items and ad hoc board items distinct at the type level.

- [ ] **Step 4: Add SQLite tables and store methods**

Add tables:
- `boards`
- `board_items`
- `board_probe_results`

Add store methods for:
- create/list/get board
- add/remove board item
- list board items
- insert/list board probe results

Keep board-only items out of the main monitor inventory.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: PASS for the new board persistence test.

- [ ] **Step 6: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/domain/types.ts /home/monkey/superpowers/apitest/packages/server/src/domain/store.ts /home/monkey/superpowers/apitest/packages/server/tests/app.test.ts
git commit -m "feat: add live board storage"
```

### Task 2: Expose board APIs with auth rules

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/app.ts`
- Test: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`

- [ ] **Step 1: Write the failing API tests**

Add tests for:
- creating a board
- adding an existing monitor to a board
- adding an ad hoc HTTP or TCP board item
- fetching board detail
- ensuring viewer can read but only admin can mutate

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: FAIL because board endpoints are missing.

- [ ] **Step 3: Implement minimal endpoints**

Add:
- `GET /api/boards`
- `POST /api/boards`
- `GET /api/boards/:id`
- `POST /api/boards/:id/items`
- `DELETE /api/boards/:id/items/:itemId`

Reuse current auth middleware:
- read allowed for logged-in users
- mutate allowed for admin only

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: PASS for board API coverage.

- [ ] **Step 5: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/app.ts /home/monkey/superpowers/apitest/packages/server/tests/app.test.ts
git commit -m "feat: add live board api"
```

### Task 3: Schedule board-only ad hoc probes

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/domain/probe-scheduler.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/domain/store.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/app.ts`
- Test: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`

- [ ] **Step 1: Write the failing scheduler tests**

Add tests that create a board with an ad hoc item, advance fake time, and expect:
- an immediate first probe
- stored board probe results
- referenced monitor items still using regular monitor results

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: FAIL because scheduler only knows about monitors.

- [ ] **Step 3: Implement minimal scheduler support**

Extend scheduler to:
- list active board ad hoc items
- run probes using existing HTTP/TCP probe transport
- store results in `board_probe_results`

Do not create monitor records for ad hoc board items.

- [ ] **Step 4: Update board detail mapping**

When loading a board:
- referenced monitor items should include latest monitor metrics and latest result timing
- ad hoc items should include latest board probe result and timing

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: PASS for immediate and recurring board probe behavior.

- [ ] **Step 6: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/src/domain/probe-scheduler.ts /home/monkey/superpowers/apitest/packages/server/src/domain/store.ts /home/monkey/superpowers/apitest/packages/server/src/app.ts /home/monkey/superpowers/apitest/packages/server/tests/app.test.ts
git commit -m "feat: schedule live board adhoc probes"
```

### Task 4: Add frontend board services and routing

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/web/src/types/boards.ts`
- Create: `/home/monkey/superpowers/apitest/packages/web/src/services/boards.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/router/index.tsx`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/App.tsx`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/context/app-provider.tsx`
- Test: `/home/monkey/superpowers/apitest/packages/web/src/app.test.tsx`

- [ ] **Step 1: Write the failing routing/navigation test**

Add a frontend test that expects a live board entry in navigation and a routable page title for the new feature.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w @apitest/web -- src/app.test.tsx`
Expected: FAIL because board route and navigation do not exist.

- [ ] **Step 3: Add types and service methods**

Implement client types and service helpers for:
- `fetchBoards`
- `createBoard`
- `fetchBoardDetail`
- `addBoardItem`
- `removeBoardItem`

- [ ] **Step 4: Add route and navigation**

Add a new route namespace such as:
- `/boards`
- `/boards/:id`

Expose a navigation entry that fits the current information architecture.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -w @apitest/web -- src/app.test.tsx`
Expected: PASS for route and navigation presence.

- [ ] **Step 6: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/web/src/types/boards.ts /home/monkey/superpowers/apitest/packages/web/src/services/boards.ts /home/monkey/superpowers/apitest/packages/web/src/router/index.tsx /home/monkey/superpowers/apitest/packages/web/src/App.tsx /home/monkey/superpowers/apitest/packages/web/src/context/app-provider.tsx /home/monkey/superpowers/apitest/packages/web/src/app.test.tsx
git commit -m "feat: add live board navigation"
```

### Task 5: Build board creation and item management UI

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.tsx`
- Create: `/home/monkey/superpowers/apitest/packages/web/src/components/board-form.tsx`
- Create: `/home/monkey/superpowers/apitest/packages/web/src/components/board-item-form.tsx`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/styles.css`
- Test: `/home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.test.tsx`

- [ ] **Step 1: Write the failing page tests**

Add tests for:
- creating a board
- adding an existing monitor item
- adding an ad hoc HTTP item
- adding an ad hoc TCP item

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w @apitest/web -- src/pages/boards-page.test.tsx`
Expected: FAIL because the page and forms do not exist.

- [ ] **Step 3: Implement minimal board management page**

Create a page that includes:
- board list or selector
- create board form
- add existing monitor flow
- add ad hoc item form for HTTP/TCP

Keep styling aligned with the current console UI.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -w @apitest/web -- src/pages/boards-page.test.tsx`
Expected: PASS for create and add-item flows.

- [ ] **Step 5: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.tsx /home/monkey/superpowers/apitest/packages/web/src/components/board-form.tsx /home/monkey/superpowers/apitest/packages/web/src/components/board-item-form.tsx /home/monkey/superpowers/apitest/packages/web/src/styles.css /home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.test.tsx
git commit -m "feat: add live board management ui"
```

### Task 6: Render circular status cards with countdown ring

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/web/src/components/live-board-card.tsx`
- Create: `/home/monkey/superpowers/apitest/packages/web/src/components/live-board-ring.tsx`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.tsx`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/styles.css`
- Test: `/home/monkey/superpowers/apitest/packages/web/src/components/live-board-card.test.tsx`

- [ ] **Step 1: Write the failing component tests**

Add tests that verify:
- success state renders green status text and ring class
- failure state renders red status text and ring class
- ring progress reaches about 50% at half interval
- unknown state renders neutral style

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -w @apitest/web -- src/components/live-board-card.test.tsx`
Expected: FAIL because the circular card components do not exist.

- [ ] **Step 3: Implement progress computation**

Compute progress from:
- `startedAt`
- `intervalSeconds`
- current time from a ticking hook

Return a normalized 0-1 value for ring progress without relying on CSS animation drift.

- [ ] **Step 4: Implement SVG ring and status card**

Use `SVG circle` stroke-dashoffset or equivalent to render:
- a neutral track
- a colored progress ring
- centered health dot and status label

Color rules:
- success = deep green
- failed = red
- unknown = neutral gray

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -w @apitest/web -- src/components/live-board-card.test.tsx`
Expected: PASS for progress and status rendering.

- [ ] **Step 6: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/web/src/components/live-board-card.tsx /home/monkey/superpowers/apitest/packages/web/src/components/live-board-ring.tsx /home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.tsx /home/monkey/superpowers/apitest/packages/web/src/styles.css /home/monkey/superpowers/apitest/packages/web/src/components/live-board-card.test.tsx
git commit -m "feat: add live board countdown cards"
```

### Task 7: Verify end-to-end behavior

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.test.tsx`

- [ ] **Step 1: Add end-to-end regression coverage**

Cover:
- referenced monitor items and ad hoc board items coexisting
- board detail polling refresh
- viewer read access and admin mutation access

- [ ] **Step 2: Run targeted tests**

Run: `npm run test -w @apitest/server -- tests/app.test.ts`
Expected: PASS

Run: `npm run test -w @apitest/web -- src/app.test.tsx src/pages/boards-page.test.tsx src/components/live-board-card.test.tsx`
Expected: PASS

- [ ] **Step 3: Run full build verification**

Run: `npm run build`
Expected: PASS for both workspaces.

- [ ] **Step 4: Commit**

```bash
git add /home/monkey/superpowers/apitest/packages/server/tests/app.test.ts /home/monkey/superpowers/apitest/packages/web/src/pages/boards-page.test.tsx
git commit -m "test: verify live board end to end behavior"
```
