# Security Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add first-phase backend security controls for authentication, monitor mutations, and the developer tools proxy.

**Architecture:** Keep the first phase server-side and focused on middleware plus request guards. Add lightweight in-process rate limiting for login, monitor write endpoints, and developer tools requests, then add explicit developer-tools network policy checks before any outbound HTTP or TCP connection is attempted.

**Tech Stack:** Express, TypeScript, Zod, Vitest, Supertest, Node `net`

---

### Task 1: Add failing tests for first-phase security controls

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`

- [ ] **Step 1: Write failing tests for login throttling**
- [ ] **Step 2: Run the targeted server tests and confirm the new assertions fail for the expected reasons**
- [ ] **Step 3: Write failing tests for monitor mutation throttling**
- [ ] **Step 4: Run the targeted server tests and confirm the new assertions fail**
- [ ] **Step 5: Write failing tests for developer-tools throttling and private-network blocking**
- [ ] **Step 6: Run the targeted server tests and confirm the new assertions fail**

### Task 2: Implement shared server security guards

**Files:**
- Create: `/home/monkey/superpowers/apitest/packages/server/src/security/rate-limit.ts`
- Create: `/home/monkey/superpowers/apitest/packages/server/src/security/network-policy.ts`
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/app.ts`

- [ ] **Step 1: Add a lightweight in-memory rate limiter with fixed-window counters keyed by route, actor, and IP**
- [ ] **Step 2: Add request helpers that extract a stable client IP and user identity**
- [ ] **Step 3: Add HTTP/TCP target validation that blocks localhost, loopback, RFC1918, link-local, and metadata-style destinations**
- [ ] **Step 4: Re-run the targeted server tests to move the suite from red to green**

### Task 3: Wire the new guards into auth, monitor writes, and developer tools

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/src/app.ts`

- [ ] **Step 1: Apply login throttling before credential verification**
- [ ] **Step 2: Apply monitor write throttling to create, update, and delete endpoints**
- [ ] **Step 3: Apply developer-tools throttling and network-policy checks to HTTP and TCP requests**
- [ ] **Step 4: Set outbound HTTP proxy requests to `redirect: \"manual\"` so blocked targets cannot be reached through redirects**
- [ ] **Step 5: Run the targeted server tests again and confirm all security tests pass**

### Task 4: Verify the integrated server behavior

**Files:**
- Modify: `/home/monkey/superpowers/apitest/packages/server/tests/app.test.ts`

- [ ] **Step 1: Run the full server test suite**
- [ ] **Step 2: Run the workspace build to confirm the server compiles with the new security modules**
- [ ] **Step 3: Summarize the new first-phase limits and the remaining follow-up items (password hashing, audit logs, persistent throttling state)**
