import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Pool } from "pg";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { MonitorStore, schemaNameFromFile } from "../src/domain/store";
import * as networkPolicy from "../src/security/network-policy";

const TEST_DATABASE_URL =
  process.env.API_MONITOR_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/apitest";

const createTestApp = (options: Parameters<typeof createApp>[0] = {}) =>
  createApp({
    enableAuth: false,
    probeTransport: vi.fn().mockResolvedValue({
      statusCode: 200,
      durationMs: 25,
      body: { ok: true }
    }),
    ...options
  });

const createSchemaPool = (databaseFile: string) =>
  new Pool({
    connectionString: TEST_DATABASE_URL,
    options: `-c search_path=${schemaNameFromFile(databaseFile)},public`
  });

const createDeferred = <T>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, resolve, reject };
};

describe("createApp", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns dashboard metrics and monitor inventory", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).get("/api/dashboard");

    expect(response.status).toBe(200);
    expect(response.body.summary.totalMonitors).toBeGreaterThan(0);
    expect(response.body.summary.averageSuccessRate).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(response.body.monitors)).toBe(true);
    expect(response.body.monitors[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        name: expect.any(String),
        latestStatus: expect.any(String),
        p95LatencyMs: expect.any(Number)
      })
    );
  });

  it("disables a monitor without deleting it, excludes it from dashboard stats, and keeps disabled board references visible", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "disabled-monitor.db");
    const app = createTestApp({ databaseFile });

    const createBoardResponse = await request(app).post("/api/boards").send({
      name: "Upgrade Window"
    });
    expect(createBoardResponse.status).toBe(201);

    const boardId = createBoardResponse.body.id as string;
    const createItemResponse = await request(app).post(`/api/boards/${boardId}/items`).send({
      source: {
        type: "monitor",
        monitorId: "catalog-api"
      }
    });
    expect(createItemResponse.status).toBe(201);

    const disableResponse = await request(app).post("/api/monitors/catalog-api/disable").send({});
    expect(disableResponse.status).toBe(200);
    expect(disableResponse.body).toEqual(
      expect.objectContaining({
        id: "catalog-api",
        enabled: false
      })
    );

    const dashboardResponse = await request(app).get("/api/dashboard");
    expect(dashboardResponse.status).toBe(200);
    expect(dashboardResponse.body.summary.totalMonitors).toBe(1);
    expect(dashboardResponse.body.monitors.map((monitor: { id: string }) => monitor.id)).not.toContain("catalog-api");

    const boardDetailResponse = await request(app).get(`/api/boards/${boardId}`);
    expect(boardDetailResponse.status).toBe(200);
    expect(boardDetailResponse.body.items[0]).toEqual(
      expect.objectContaining({
        source: {
          type: "monitor",
          monitorId: "catalog-api"
        },
        monitorSnapshot: expect.objectContaining({
          id: "catalog-api",
          enabled: false
        }),
        latestMonitorMetrics: expect.objectContaining({
          displayStatus: "disabled"
        })
      })
    );
  });

  it("returns a standard health response", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok"
    });
  });

  it("returns split liveness and readiness health responses", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const [liveResponse, readyResponse] = await Promise.all([request(app).get("/health/live"), request(app).get("/health/ready")]);

    expect(liveResponse.status).toBe(200);
    expect(liveResponse.body).toEqual({
      status: "ok"
    });
    expect(readyResponse.status).toBe(200);
    expect(readyResponse.body).toEqual({
      status: "ok"
    });
  });

  it("returns a system health snapshot and runs a manual self-check", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "system-health.db");
    const app = createApp({ databaseFile });
    const agent = request.agent(app);

    const loginResponse = await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });
    expect(loginResponse.status).toBe(200);

    const healthResponse = await agent.get("/api/system/health");

    expect(healthResponse.status).toBe(200);
    expect(healthResponse.body).toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({
          apiStatus: "healthy",
          databaseStatus: "healthy",
          schedulerStatus: expect.any(String),
          monitorCount: expect.any(Number),
          boardCount: expect.any(Number),
          queuedRequestCount: expect.any(Number),
          inFlightRequestCount: expect.any(Number)
        }),
        diagnostics: expect.objectContaining({
          failureReasons: expect.any(Array),
          slowRequests: expect.any(Array),
          statusCounts: expect.any(Object)
        }),
        latestSelfCheck: null
      })
    );

    const selfCheckResponse = await agent.post("/api/system/self-check").send({});

    expect(selfCheckResponse.status).toBe(200);
    expect(selfCheckResponse.body).toEqual(
      expect.objectContaining({
        status: expect.stringMatching(/healthy|warning|failure/),
        checks: expect.arrayContaining([
          expect.objectContaining({
            key: "api",
            status: "healthy"
          }),
          expect.objectContaining({
            key: "database",
            status: "healthy"
          }),
          expect.objectContaining({
            key: "scheduler",
            status: expect.stringMatching(/healthy|warning/)
          })
        ])
      })
    );
  });

  it("tracks in-flight and recently completed system requests", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "system-requests.db");
    const deferred = createDeferred<Response>();
    const fetchMock = vi.fn().mockReturnValue(deferred.promise);
    vi.stubGlobal("fetch", fetchMock);

    const app = createApp({ databaseFile });
    const agent = request.agent(app);

    const loginResponse = await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });
    expect(loginResponse.status).toBe(200);

    const pendingRequest = agent.post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "https://example.com/health",
      followRedirects: false,
      timeoutMs: 5000
    });

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const requestsResponse = await agent.get("/api/system/requests");

    expect(requestsResponse.status).toBe(200);
    expect(requestsResponse.body.inFlight).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceType: "api_console",
          target: "https://example.com/health",
          status: "running"
        })
      ])
    );

    deferred.resolve(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "content-type": "application/json" }
      })
    );
    await pendingRequest;

    const completedResponse = await agent.get("/api/system/requests");

    expect(completedResponse.status).toBe(200);
    expect(completedResponse.body.recent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceType: "api_console",
          target: "https://example.com/health",
          status: "success",
          statusCode: 200
        })
      ])
    );
  });

  it("requires login before serving protected routes", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).get("/api/dashboard");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      message: "Authentication required"
    });
  });

  it("authenticates a user and returns the current session user", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });
    const agent = request.agent(app);

    const loginResponse = await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body).toEqual({
      user: {
        username: "admin",
        role: "admin"
      }
    });

    const meResponse = await agent.get("/api/auth/me");

    expect(meResponse.status).toBe(200);
    expect(meResponse.body).toEqual({
      user: {
        username: "admin",
        role: "admin"
      }
    });
  });

  it("rejects oversized login, board, and monitor payloads", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "limits.db")
    });

    const oversizedLoginResponse = await request(app).post("/api/auth/login").send({
      username: "a".repeat(33),
      password: "123456"
    });

    expect(oversizedLoginResponse.status).toBe(400);
    expect(oversizedLoginResponse.body).toEqual(
      expect.objectContaining({
        message: "Invalid login payload",
        issues: expect.any(Array)
      })
    );

    const oversizedBoardResponse = await request(app).post("/api/boards").send({
      name: "b".repeat(65)
    });

    expect(oversizedBoardResponse.status).toBe(400);
    expect(oversizedBoardResponse.body).toEqual(
      expect.objectContaining({
        message: "Invalid board payload",
        issues: expect.any(Array)
      })
    );

    const oversizedMonitorResponse = await request(app).post("/api/monitors").send({
      type: "http",
      name: "m".repeat(65),
      groupName: "g".repeat(33),
      url: `https://example.com/${"x".repeat(2050)}`,
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(oversizedMonitorResponse.status).toBe(400);
    expect(oversizedMonitorResponse.body).toEqual(
      expect.objectContaining({
        message: "Invalid monitor payload",
        issues: expect.any(Array)
      })
    );
  });

  it("stores seeded passwords as hashes while still allowing login", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db");
    const app = createApp({ databaseFile });
    const database = createSchemaPool(databaseFile);

    const loginResponse = await request(app).post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    expect(loginResponse.status).toBe(200);

    const userRow = (
      await database.query<{ password: string }>(
        "SELECT password FROM users WHERE normalized_username = $1",
        ["admin"]
      )
    ).rows[0];

    expect(userRow.password).not.toBe("123456");
    expect(userRow.password.startsWith("scrypt$")).toBe(true);
    await database.end();
  });

  it("expires sessions after an idle timeout", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T05:00:00.000Z"));

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });
    const agent = request.agent(app);

    const loginResponse = await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    expect(loginResponse.status).toBe(200);

    vi.setSystemTime(new Date("2026-03-19T07:30:01.000Z"));

    const expiredResponse = await agent.get("/api/auth/me");

    expect(expiredResponse.status).toBe(401);
    expect(expiredResponse.body).toEqual({
      message: "Authentication required"
    });
  });

  it("lets logged-in users read boards while only admins can mutate them", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board.db");
    const app = createApp({ databaseFile });
    const admin = request.agent(app);
    const viewer = request.agent(app);

    const anonymousListResponse = await request(app).get("/api/boards");
    expect(anonymousListResponse.status).toBe(401);
    expect(anonymousListResponse.body).toEqual({
      message: "Authentication required"
    });

    const adminLoginResponse = await admin.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });
    expect(adminLoginResponse.status).toBe(200);

    const viewerLoginResponse = await viewer.post("/api/auth/login").send({
      username: "viewer",
      password: "123456"
    });
    expect(viewerLoginResponse.status).toBe(200);

    const viewerCreateBoardResponse = await viewer.post("/api/boards").send({
      name: "Viewer Board"
    });
    expect(viewerCreateBoardResponse.status).toBe(403);
    expect(viewerCreateBoardResponse.body).toEqual({
      message: "Admin role required"
    });

    const createBoardResponse = await admin.post("/api/boards").send({
      name: "Upgrade Window"
    });

    expect(createBoardResponse.status).toBe(201);
    expect(createBoardResponse.body).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        name: "Upgrade Window",
        createdAt: expect.any(String)
      })
    );

    const boardId = createBoardResponse.body.id as string;

    const secondBoardResponse = await admin.post("/api/boards").send({
      name: "Second Window"
    });
    expect(secondBoardResponse.status).toBe(201);
    const secondBoardId = secondBoardResponse.body.id as string;

    const updateBoardResponse = await admin.put(`/api/boards/${boardId}`).send({
      name: "Release Window"
    });
    expect(updateBoardResponse.status).toBe(200);
    expect(updateBoardResponse.body).toEqual(
      expect.objectContaining({
        id: boardId,
        name: "Release Window"
      })
    );

    const anonymousDetailResponse = await request(app).get(`/api/boards/${boardId}`);
    expect(anonymousDetailResponse.status).toBe(401);
    expect(anonymousDetailResponse.body).toEqual({
      message: "Authentication required"
    });

    const viewerListResponse = await viewer.get("/api/boards");
    expect(viewerListResponse.status).toBe(200);
    expect(viewerListResponse.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: boardId,
          name: "Release Window",
          createdAt: createBoardResponse.body.createdAt
        })
      ])
    );

    const viewerDetailResponse = await viewer.get(`/api/boards/${boardId}`);
    expect(viewerDetailResponse.status).toBe(200);
    expect(viewerDetailResponse.body).toEqual(
      expect.objectContaining({
        id: boardId,
        name: "Release Window",
        items: []
      })
    );

    const viewerCreateItemResponse = await viewer.post(`/api/boards/${boardId}/items`).send({
      source: {
        type: "http",
        name: "Viewer Blocked HTTP",
        groupName: "upgrade",
        url: "https://example.com/release/health",
        method: "GET",
        intervalSeconds: 30,
        timeoutMs: 2000,
        expectedStatusCodes: [200]
      }
    });

    expect(viewerCreateItemResponse.status).toBe(403);
    expect(viewerCreateItemResponse.body).toEqual({
      message: "Admin role required"
    });

    const viewerReorderResponse = await viewer.put("/api/boards/order").send({
      orderedIds: [secondBoardId, boardId]
    });
    expect(viewerReorderResponse.status).toBe(403);
    expect(viewerReorderResponse.body).toEqual({
      message: "Admin role required"
    });

    const reorderResponse = await admin.put("/api/boards/order").send({
      orderedIds: [secondBoardId, boardId]
    });
    expect(reorderResponse.status).toBe(200);

    const reorderedListResponse = await viewer.get("/api/boards");
    expect(reorderedListResponse.status).toBe(200);
    expect(reorderedListResponse.body[0]).toEqual(
      expect.objectContaining({
        id: secondBoardId,
        name: "Second Window"
      })
    );
    expect(reorderedListResponse.body[1]).toEqual(
      expect.objectContaining({
        id: boardId,
        name: "Release Window"
      })
    );

    const createItemResponse = await admin.post(`/api/boards/${boardId}/items`).send({
      source: {
        type: "http",
        name: "Release API",
        groupName: "upgrade",
        url: "https://example.com/release/health",
        method: "GET",
        intervalSeconds: 30,
        timeoutMs: 2000,
        expectedStatusCodes: [200]
      }
    });

    expect(createItemResponse.status).toBe(201);
    const boardItemId = createItemResponse.body.id as string;

    const viewerBoardItemResponse = await viewer.get(`/api/boards/${boardId}/items/${boardItemId}`);
    expect(viewerBoardItemResponse.status).toBe(200);
    expect(viewerBoardItemResponse.body).toEqual(
      expect.objectContaining({
        id: boardItemId,
        boardId,
        source: expect.objectContaining({
          type: "http",
          name: "Release API"
        }),
        latestProbeResult: expect.anything()
      })
    );
    expect(createItemResponse.body).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        boardId,
        source: {
          type: "http",
          name: "Release API",
          groupName: "upgrade",
          url: "https://example.com/release/health",
          method: "GET",
          intervalSeconds: 30,
          timeoutMs: 2000,
          expectedStatusCodes: [200]
        },
        createdAt: expect.any(String)
      })
    );

    const itemId = createItemResponse.body.id as string;

    const viewerDeleteItemResponse = await viewer.delete(`/api/boards/${boardId}/items/${itemId}`);
    expect(viewerDeleteItemResponse.status).toBe(403);
    expect(viewerDeleteItemResponse.body).toEqual({
      message: "Admin role required"
    });

    const detailAfterItemResponse = await viewer.get(`/api/boards/${boardId}`);
    expect(detailAfterItemResponse.status).toBe(200);
    expect(detailAfterItemResponse.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: itemId,
          boardId,
          source: {
            type: "http",
            name: "Release API",
            groupName: "upgrade",
            url: "https://example.com/release/health",
            method: "GET",
            intervalSeconds: 30,
            timeoutMs: 2000,
            expectedStatusCodes: [200]
          },
          latestProbeResult: expect.objectContaining({
            id: expect.any(String),
            status: expect.any(String)
          })
        })
      ])
    );

    const deleteItemResponse = await admin.delete(`/api/boards/${boardId}/items/${itemId}`);
    expect(deleteItemResponse.status).toBe(204);

    const detailAfterDeleteResponse = await viewer.get(`/api/boards/${boardId}`);
    expect(detailAfterDeleteResponse.status).toBe(200);
    expect(detailAfterDeleteResponse.body.items).toEqual([]);

    const deleteBoardResponse = await admin.delete(`/api/boards/${boardId}`);
    expect(deleteBoardResponse.status).toBe(204);

    const detailAfterBoardDeleteResponse = await viewer.get(`/api/boards/${boardId}`);
    expect(detailAfterBoardDeleteResponse.status).toBe(404);
  });

  it("starts successfully against an isolated postgres schema", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db");
    const app = createApp({ databaseFile });
    const response = await request(app).get("/health");
    const database = createSchemaPool(databaseFile);
    const sessionColumns = await database.query("SELECT last_seen_at FROM sessions LIMIT 0");

    expect(response.status).toBe(200);
    expect(sessionColumns.fields.some((column) => column.name === "last_seen_at")).toBe(true);

    await database.end();
  });

  it("throttles repeated failed login attempts", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T02:00:00.000Z"));

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app).post("/api/auth/login").send({
        username: "admin",
        password: "wrong-password"
      });

      expect(response.status).toBe(401);
    }

    const throttledResponse = await request(app).post("/api/auth/login").send({
      username: "admin",
      password: "wrong-password"
    });

    expect(throttledResponse.status).toBe(429);
    expect(throttledResponse.body).toEqual(
      expect.objectContaining({
      message: "Too many requests"
      })
    );
  });

  it("throttles repeated board creation requests", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T06:00:00.000Z"));

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board-rate.db")
    });
    const agent = request.agent(app);

    const loginResponse = await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });
    expect(loginResponse.status).toBe(200);

    for (let index = 0; index < 5; index += 1) {
      const response = await agent.post("/api/boards").send({
        name: `Release Window ${index}`
      });

      expect(response.status).toBe(201);
    }

    const throttledResponse = await agent.post("/api/boards").send({
      name: "Release Window 6"
    });

    expect(throttledResponse.status).toBe(429);
    expect(throttledResponse.body).toEqual(
      expect.objectContaining({
        message: "Too many requests"
      })
    );
  });

  it("rejects creating more than 20 boards", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board-limit.db");
    const store = new MonitorStore({ databaseFile });

    for (let index = 0; index < 20; index += 1) {
      await store.createBoard({
        name: `Board ${index + 1}`
      });
    }

    const app = createApp({ databaseFile });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const overflowResponse = await agent.post("/api/boards").send({
      name: "Board 21"
    });

    expect(overflowResponse.status).toBe(409);
    expect(overflowResponse.body).toEqual({
      message: "Board limit reached. Maximum 20 boards."
    });
  });

  it("rejects creating more than 25 items in a single board", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board-item-limit.db");
    const store = new MonitorStore({ databaseFile });
    const board = await store.createBoard({ name: "Upgrade Window" });
    if (!board) {
      throw new Error("Expected board to be created");
    }

    for (let index = 0; index < 25; index += 1) {
      await store.addBoardItem(board.id, {
        source: {
          type: "http",
          name: `Temp ${index + 1}`,
          groupName: "upgrade",
          url: `https://example.com/check-${index + 1}`,
          method: "GET",
          intervalSeconds: 30,
          timeoutMs: 2000,
          expectedStatusCodes: [200]
        }
      });
    }

    const app = createApp({ databaseFile });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const overflowResponse = await agent.post(`/api/boards/${board.id}/items`).send({
      source: {
        type: "http",
        name: "Temp 26",
        groupName: "upgrade",
        url: "https://example.com/check-26",
        method: "GET",
        intervalSeconds: 30,
        timeoutMs: 2000,
        expectedStatusCodes: [200]
      }
    });

    expect(overflowResponse.status).toBe(409);
    expect(overflowResponse.body).toEqual({
      message: "Board item limit reached. Maximum 25 items per board."
    });
  });

  it("rejects creating more than 200 monitors", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor-limit.db");
    const store = new MonitorStore({ databaseFile });

    for (let index = 0; index < 198; index += 1) {
      await store.addMonitor({
        type: "http",
        name: `Seed Monitor ${index + 1}`,
        groupName: "seed",
        url: `https://example.com/seed-${index + 1}`,
        method: "GET",
        intervalSeconds: 60,
        timeoutMs: 2000,
        expectedStatusCodes: [200]
      });
    }

    const app = createApp({ databaseFile });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const overflowResponse = await agent.post("/api/monitors").send({
      type: "http",
      name: "Overflow Monitor",
      groupName: "seed",
      url: "https://example.com/overflow",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 2000,
      expectedStatusCodes: [200]
    });

    expect(overflowResponse.status).toBe(409);
    expect(overflowResponse.body).toEqual({
      message: "Monitor limit reached. Maximum 200 monitors."
    });
  });

  it("shares the login throttle bucket across username variants for the same account", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T02:30:00.000Z"));

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const usernames = ["admin", "Admin", " admin ", "ADMIN", "aDmIn"];

    for (const username of usernames) {
      const response = await request(app).post("/api/auth/login").send({
        username,
        password: "wrong-password"
      });

      expect(response.status).toBe(401);
    }

    const throttledResponse = await request(app).post("/api/auth/login").send({
      username: " admin ",
      password: "wrong-password"
    });

    expect(throttledResponse.status).toBe(429);
    expect(throttledResponse.body).toEqual(
      expect.objectContaining({
        message: "Too many requests"
      })
    );
  });

  it("blocks viewer users from mutating monitor data", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "viewer",
      password: "123456"
    });

    const createResponse = await agent.post("/api/monitors").send({
      type: "http",
      name: "Viewer Blocked",
      groupName: "orders",
      url: "https://orders.internal/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(createResponse.status).toBe(403);
    expect(createResponse.body).toEqual({
      message: "Admin role required"
    });
  });

  it("creates a new monitor from the configuration endpoint", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).post("/api/monitors").send({
      type: "http",
      name: "Billing Health",
      groupName: "payments",
      url: "https://billing.internal/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe("Billing Health");
    expect(response.body.intervalSeconds).toBe(60);
  });

  it("throttles repeated monitor creation requests", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T03:00:00.000Z"));

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      probeTransport: vi.fn().mockResolvedValue({
        statusCode: 200,
        durationMs: 25,
        body: { ok: true }
      })
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    for (let index = 0; index < 5; index += 1) {
      const response = await agent.post("/api/monitors").send({
        type: "http",
        name: `Rate Limited Monitor ${index}`,
        groupName: "payments",
        url: `https://billing.internal/health/${index}`,
        method: "GET",
        intervalSeconds: 60,
        timeoutMs: 5000,
        expectedStatusCodes: [200]
      });

      expect(response.status).toBe(201);
    }

    const throttledResponse = await agent.post("/api/monitors").send({
      type: "http",
      name: "Rate Limited Monitor 6",
      groupName: "payments",
      url: "https://billing.internal/health/6",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(throttledResponse.status).toBe(429);
    expect(throttledResponse.body).toEqual(
      expect.objectContaining({
        message: "Too many requests"
      })
    );
  });

  it("creates a tcp monitor from the configuration endpoint", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).post("/api/monitors").send({
      type: "tcp",
      name: "Redis Port",
      groupName: "cache",
      host: "10.0.0.5",
      port: 6379,
      intervalSeconds: 30,
      timeoutMs: 2000
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(
      expect.objectContaining({
        type: "tcp",
        name: "Redis Port",
        host: "10.0.0.5",
        port: 6379
      })
    );
  });

  it("deletes a monitor from the configuration endpoint", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).delete("/api/monitors/catalog-api");

    expect(response.status).toBe(204);

    const dashboard = await request(app).get("/api/dashboard");
    expect(dashboard.body.monitors.some((item: { id: string }) => item.id === "catalog-api")).toBe(false);
  });

  it("returns 404 when deleting a missing monitor", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).delete("/api/monitors/missing-monitor");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      message: "Monitor not found"
    });
  });

  it("persists created monitors in postgres across app instances", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db");
    const firstApp = createTestApp({ databaseFile });

    const createResponse = await request(firstApp).post("/api/monitors").send({
      type: "http",
      name: "Orders Health",
      groupName: "orders",
      url: "https://orders.internal/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(createResponse.status).toBe(201);

    const secondApp = createTestApp({ databaseFile });
    const dashboard = await request(secondApp).get("/api/dashboard");

    expect(dashboard.body.monitors.some((item: { name: string }) => item.name === "Orders Health")).toBe(true);
  });

  it("persists boards, board items, and board probe results in postgres across store instances", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board.db");
    const firstStore = new MonitorStore({ databaseFile });

    await expect(firstStore.createBoard({ name: "   " })).resolves.toBeNull();

    const board = await firstStore.createBoard({ name: "Upgrade Window" });
    if (!board) {
      throw new Error("Expected board to be created");
    }
    expect(board).toEqual(
      expect.objectContaining({
        name: "Upgrade Window",
        createdAt: expect.any(String)
      })
    );

    const monitorItem = await firstStore.addBoardItem(board.id, {
      source: {
        type: "monitor",
        monitorId: "catalog-api"
      }
    });
    if (!monitorItem) {
      throw new Error("Expected monitor board item to be created");
    }
    expect(monitorItem).toEqual(
      expect.objectContaining({
        boardId: board.id,
        source: {
          type: "monitor",
          monitorId: "catalog-api"
        },
        createdAt: expect.any(String)
      })
    );

    const tcpItem = await firstStore.addBoardItem(board.id, {
      source: {
        type: "tcp",
        name: "Redis",
        groupName: "cache",
        host: "10.0.0.5",
        port: 6379,
        intervalSeconds: 30,
        timeoutMs: 2000
      }
    });
    if (!tcpItem) {
      throw new Error("Expected tcp board item to be created");
    }
    expect(tcpItem).toEqual(
      expect.objectContaining({
        boardId: board.id,
        source: expect.objectContaining({
          type: "tcp",
          host: "10.0.0.5",
          port: 6379
        }),
        createdAt: expect.any(String)
      })
    );

    const olderProbeResult = await firstStore.insertBoardProbeResult({
      id: "board-probe-0",
      boardItemId: tcpItem.id,
      startedAt: "2026-03-19T03:59:00.000Z",
      durationMs: 39,
      status: "failure",
      statusCode: 500,
      errorMessage: "Timeout"
    });
    if (!olderProbeResult) {
      throw new Error("Expected older board probe result to be stored");
    }
    expect(olderProbeResult).toEqual(
      expect.objectContaining({
        id: "board-probe-0",
        boardItemId: tcpItem.id,
        startedAt: "2026-03-19T03:59:00.000Z",
        durationMs: 39,
        status: "failure",
        statusCode: 500,
        errorMessage: "Timeout"
      })
    );

    const probeResult = await firstStore.insertBoardProbeResult({
      id: "board-probe-1",
      boardItemId: tcpItem.id,
      startedAt: "2026-03-19T04:00:00.000Z",
      durationMs: 42,
      status: "success",
      statusCode: 200
    });
    if (!probeResult) {
      throw new Error("Expected board probe result to be stored");
    }
    expect(probeResult).toEqual(
      expect.objectContaining({
        id: "board-probe-1",
        boardItemId: tcpItem.id,
        status: "success",
        statusCode: 200
      })
    );

    const secondStore = new MonitorStore({ databaseFile });
    const detail = await secondStore.getBoardDetail(board.id);
    if (!detail) {
      throw new Error("Expected board detail");
    }

    expect(detail).toEqual(
      expect.objectContaining({
        id: board.id,
        name: "Upgrade Window",
        items: expect.arrayContaining([
          expect.objectContaining({
            id: monitorItem.id,
            boardId: board.id,
            source: {
              type: "monitor",
              monitorId: "catalog-api"
            },
            latestMonitorMetrics: expect.objectContaining({
              totalChecks: 3,
              latestStatus: "failure"
            }),
            latestMonitorResult: expect.objectContaining({
              startedAt: "2026-03-18T12:02:00.000Z",
              status: "failure"
            }),
            latestProbeResult: null
          }),
          expect.objectContaining({
            id: tcpItem.id,
            boardId: board.id,
            source: expect.objectContaining({
              type: "tcp",
              name: "Redis",
              groupName: "cache",
              host: "10.0.0.5",
              port: 6379,
              intervalSeconds: 30,
              timeoutMs: 2000
            }),
            latestProbeResult: expect.objectContaining({
              id: "board-probe-1",
              boardItemId: tcpItem.id,
              startedAt: "2026-03-19T04:00:00.000Z",
              durationMs: 42,
              status: "success",
              statusCode: 200
            })
          })
        ])
      })
    );

    expect(detail.createdAt).toBe(board.createdAt);
    expect(detail.items.find((item) => item.id === monitorItem.id)?.createdAt).toBe(monitorItem.createdAt);
    expect(detail.items.find((item) => item.id === tcpItem.id)?.createdAt).toBe(tcpItem.createdAt);
    expect(detail.items.find((item) => item.id === tcpItem.id)?.latestProbeResult?.startedAt).toBe("2026-03-19T04:00:00.000Z");
    expect(detail.items.find((item) => item.id === monitorItem.id)?.latestMonitorResult?.startedAt).toBe(
      "2026-03-18T12:02:00.000Z"
    );
  });

  it("schedules ad hoc board probes immediately and keeps them recurring", async () => {
    vi.useFakeTimers();

    const probeTransport = vi.fn().mockResolvedValue({
      statusCode: 200,
      durationMs: 25,
      body: { ok: true }
    });
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board.db");
    const app = createApp({
      databaseFile,
      enableAuth: false,
      enableScheduler: true,
      schedulerTickMs: 1000,
      probeTransport
    });

    const createBoardResponse = await request(app).post("/api/boards").send({
      name: "Upgrade Window"
    });
    expect(createBoardResponse.status).toBe(201);
    const boardId = createBoardResponse.body.id as string;

    const monitorItemResponse = await request(app).post(`/api/boards/${boardId}/items`).send({
      source: {
        type: "monitor",
        monitorId: "catalog-api"
      }
    });
    expect(monitorItemResponse.status).toBe(201);
    const monitorItemId = monitorItemResponse.body.id as string;

    const adHocItemResponse = await request(app).post(`/api/boards/${boardId}/items`).send({
      source: {
        type: "tcp",
        name: "Redis",
        groupName: "cache",
        host: "example.com",
        port: 6379,
        intervalSeconds: 10,
        timeoutMs: 2000
      }
    });
    expect(adHocItemResponse.status).toBe(201);
    const adHocItemId = adHocItemResponse.body.id as string;

    expect(probeTransport).toHaveBeenCalledTimes(1);

    const detailAfterCreate = await new MonitorStore({ databaseFile }).getBoardDetail(boardId);
    if (!detailAfterCreate) {
      throw new Error("Expected board detail after creation");
    }

    expect(detailAfterCreate.items.find((item) => item.id === monitorItemId)).toEqual(
      expect.objectContaining({
        latestMonitorMetrics: expect.objectContaining({
          totalChecks: 3,
          latestStatus: "failure"
        }),
        latestMonitorResult: expect.objectContaining({
          startedAt: "2026-03-18T12:02:00.000Z"
        }),
        latestProbeResult: null
      })
    );
    expect(detailAfterCreate.items.find((item) => item.id === adHocItemId)?.latestProbeResult).toEqual(
      expect.objectContaining({
        durationMs: 25,
        status: "success"
      })
    );

    await vi.advanceTimersByTimeAsync(20_500);

    const detailAfterInterval = await new MonitorStore({ databaseFile }).getBoardDetail(boardId);
    if (!detailAfterInterval) {
      throw new Error("Expected board detail after interval");
    }

    const recurringResult = detailAfterInterval.items.find((item) => item.id === adHocItemId)?.latestProbeResult;
    expect(probeTransport.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(recurringResult).toEqual(
      expect.objectContaining({
        durationMs: 25,
        status: "success"
      })
    );
  });

  it("rejects disallowed tcp board items before persisting them", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board.db")
    });

    const createBoardResponse = await request(app).post("/api/boards").send({
      name: "Upgrade Window"
    });
    expect(createBoardResponse.status).toBe(201);

    const createItemResponse = await request(app)
      .post(`/api/boards/${createBoardResponse.body.id}/items`)
      .send({
        source: {
          type: "tcp",
          name: "Local Redis",
          groupName: "cache",
          host: "localhost",
          port: 6379,
          intervalSeconds: 30,
          timeoutMs: 2000
        }
      });

    expect(createItemResponse.status).toBe(403);
    expect(createItemResponse.body).toEqual({
      message: "Target is not allowed"
    });
  });

  it("does not keep probing a disallowed tcp board item on later scheduler ticks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:20:00.000Z"));

    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board.db");
    const store = new MonitorStore({ databaseFile });
    const board = await store.createBoard({ name: "Upgrade Window" });
    if (!board) {
      throw new Error("Expected board to be created");
    }

    const database = createSchemaPool(databaseFile);
    await database.query(
      `
        INSERT INTO board_items (
          id,
          board_id,
          source_json,
          created_at
        )
        VALUES ($1, $2, $3, $4)
      `,
      [
        "blocked-board-item",
        board.id,
        JSON.stringify({
          type: "tcp",
          name: "Blocked Redis",
          groupName: "cache",
          host: "localhost",
          port: 6379,
          intervalSeconds: 30,
          timeoutMs: 2000
        }),
        "2026-03-19T04:20:00.000Z"
      ]
    );
    await database.end();

    const probeTransport = vi.fn().mockResolvedValue({
      statusCode: 200,
      durationMs: 25,
      body: { ok: true }
    });

    const app = createApp({
      databaseFile,
      enableAuth: false,
      enableScheduler: true,
      schedulerTickMs: 1000,
      probeTransport
    });

    await vi.advanceTimersByTimeAsync(5_000);

    expect(probeTransport).not.toHaveBeenCalled();

    const detail = await new MonitorStore({ databaseFile }).getBoardDetail(board.id);
    if (!detail) {
      throw new Error("Expected board detail");
    }

    expect(detail.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "blocked-board-item",
          source: expect.objectContaining({
            type: "tcp",
            host: "localhost"
          }),
          latestProbeResult: null
        })
      ])
    );
  });

  it("rejects duplicate monitor names", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    await request(app).post("/api/monitors").send({
      type: "http",
      name: "Orders Health",
      groupName: "orders",
      url: "https://orders.internal/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    const duplicateResponse = await request(app).post("/api/monitors").send({
      type: "http",
      name: "  orders health  ",
      groupName: "orders",
      url: "https://orders.internal/healthcheck",
      method: "GET",
      intervalSeconds: 30,
      timeoutMs: 3000,
      expectedStatusCodes: [200]
    });

    expect(duplicateResponse.status).toBe(409);
  });

  it("updates an existing monitor from the configuration endpoint", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const updateResponse = await request(app).put("/api/monitors/catalog-api").send({
      type: "http",
      name: "Catalog Health EU",
      groupName: "commerce-eu",
      url: "https://example.com/catalog-eu/health",
      method: "GET",
      intervalSeconds: 120,
      timeoutMs: 6000,
      expectedStatusCodes: [200, 204]
    });

    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body).toEqual(
      expect.objectContaining({
        id: "catalog-api",
        name: "Catalog Health EU",
        groupName: "commerce-eu",
        intervalSeconds: 120,
        timeoutMs: 6000
      })
    );

    const detailResponse = await request(app).get("/api/monitors/catalog-api");
    expect(detailResponse.body).toEqual(
      expect.objectContaining({
        name: "Catalog Health EU",
        url: "https://example.com/catalog-eu/health",
        intervalSeconds: 120,
        timeoutMs: 6000,
        expectedStatusCodes: [200, 204]
      })
    );
  });

  it("runs an immediate probe after creating a monitor", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      probeTransport: vi.fn().mockResolvedValue({
        statusCode: 200,
        durationMs: 87,
        body: { ok: true }
      })
    });

    const createResponse = await request(app).post("/api/monitors").send({
      type: "http",
      name: "Me",
      groupName: "local",
      url: "http://127.0.0.1:5173",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(createResponse.status).toBe(201);

    const dashboard = await request(app).get("/api/dashboard");
    const createdMonitor = dashboard.body.monitors.find((item: { name: string }) => item.name === "Me");

    expect(createdMonitor).toEqual(
      expect.objectContaining({
        latestStatus: "success",
        totalChecks: 1,
        averageLatencyMs: 87
      })
    );
  });

  it("keeps polling monitors on the configured interval", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      enableAuth: false,
      enableScheduler: true,
      schedulerTickMs: 50,
      probeTransport: vi.fn().mockResolvedValue({
        statusCode: 200,
        durationMs: 42
      })
    });

    await request(app).post("/api/monitors").send({
      type: "http",
      name: "Interval Check",
      groupName: "local",
      url: "http://127.0.0.1:5173",
      method: "GET",
      intervalSeconds: 10,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    await new Promise((resolve) => setTimeout(resolve, 10_500));

    const dashboard = await request(app).get("/api/dashboard");
    const createdMonitor = dashboard.body.monitors.find(
      (item: { name: string }) => item.name === "Interval Check"
    );

    expect(createdMonitor.totalChecks).toBeGreaterThanOrEqual(2);
  }, 15000);

  it("proxies api console requests through the server", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      enableAuth: false
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"status":"ok"}', {
        status: 200,
        statusText: "OK",
        headers: {
          "content-type": "application/json",
          "x-trace-id": "trace-123"
        }
      })
    );

    vi.stubGlobal("fetch", fetchMock);

    const response = await request(app).post("/api/tools/request").send({
      type: "http",
      method: "POST",
      url: "https://example.com/hooks",
      headers: {
        Authorization: "Bearer test"
      },
      body: '{"ping":true}',
      timeoutMs: 2500
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.com/hooks",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer test"
        },
        body: '{"ping":true}'
      })
    );
    expect(response.body).toEqual(
      expect.objectContaining({
        kind: "http",
        status: 200,
        statusText: "OK",
        bodyText: '{"status":"ok"}',
        headers: expect.objectContaining({
          "x-trace-id": "trace-123"
        })
      })
    );

    vi.unstubAllGlobals();
  });

  it("rejects oversized api console responses", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      enableAuth: false
    });

    const oversizedBody = "x".repeat(1024 * 1024 + 1);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(oversizedBody, {
          status: 200,
          statusText: "OK",
          headers: {
            "content-type": "text/plain"
          }
        })
      )
    );

    const response = await request(app).post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "https://example.com/huge"
    });

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      message: "Response body exceeded 1048576 bytes"
    });

    vi.unstubAllGlobals();
  });

  it("blocks tcp api console requests to localhost targets", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      enableAuth: false
    });

    const response = await request(app).post("/api/tools/request").send({
      type: "tcp",
      host: "127.0.0.1",
      port: 6379,
      timeoutMs: 2500
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      message: "Target is not allowed"
    });
  });

  it("throttles viewer developer tool requests", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:00:00.000Z"));

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"status":"ok"}', {
          status: 200,
          headers: { "content-type": "application/json" }
        })
      )
    );

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "viewer",
      password: "123456"
    });

    const firstResponse = await agent.post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "https://example.com/health"
    });

    expect(firstResponse.status).toBe(200);

    const throttledResponse = await agent.post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "https://example.com/health"
    });

    expect(throttledResponse.status).toBe(429);
    expect(throttledResponse.body).toEqual(
      expect.objectContaining({
        message: "Too many requests"
      })
    );
  });

  it("blocks viewer users from sending non-GET http developer tool requests", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"status":"ok"}', {
          status: 200,
          headers: { "content-type": "application/json" }
        })
      )
    );

    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "viewer",
      password: "123456"
    });

    const response = await agent.post("/api/tools/request").send({
      type: "http",
      method: "POST",
      url: "https://example.com/hooks",
      body: '{"ping":true}'
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      message: "Viewer role only allows GET requests in HTTP mode"
    });
  });

  it("blocks developer tool requests to localhost and unsafe local targets", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const httpResponse = await agent.post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "http://127.0.0.1:4000/health"
    });

    expect(httpResponse.status).toBe(403);
    expect(httpResponse.body).toEqual({
      message: "Target is not allowed"
    });

    const viewerAgent = request.agent(app);
    await viewerAgent.post("/api/auth/login").send({
      username: "viewer",
      password: "123456"
    });

    const tcpResponse = await viewerAgent.post("/api/tools/request").send({
      type: "tcp",
      host: "127.0.0.1",
      port: 6379
    });

    expect(tcpResponse.status).toBe(403);
    expect(tcpResponse.body).toEqual({
      message: "Target is not allowed"
    });
  });

  it("rejects monitor creation when the probe interval is below the minimum", async () => {
    const app = createTestApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db")
    });

    const response = await request(app).post("/api/monitors").send({
      type: "http",
      name: "Too Fast Monitor",
      groupName: "payments",
      url: "https://billing.internal/health",
      method: "GET",
      intervalSeconds: 5,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid monitor payload");
  });

  it("blocks developer tool requests when a hostname resolves to a private address", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      hostResolver: vi.fn().mockResolvedValue([
        {
          address: "127.0.0.1",
          family: 4
        }
      ])
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const response = await agent.post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "https://blocked.example.com/health"
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      message: "Target is not allowed"
    });
  });

  it("blocks monitor creation and update when a hostname resolves to a private address", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db"),
      enableAuth: false,
      hostResolver: vi.fn().mockResolvedValue([
        {
          address: "127.0.0.1",
          family: 4
        }
      ])
    });

    const createResponse = await request(app).post("/api/monitors").send({
      type: "http",
      name: "Blocked HTTP monitor",
      groupName: "security",
      url: "https://blocked.example.com/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(createResponse.status).toBe(403);
    expect(createResponse.body).toEqual({
      message: "Target is not allowed"
    });

    const updateResponse = await request(app).put("/api/monitors/catalog-api").send({
      type: "http",
      name: "Catalog Health",
      groupName: "commerce",
      url: "https://blocked.example.com/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(updateResponse.status).toBe(403);
    expect(updateResponse.body).toEqual({
      message: "Target is not allowed"
    });
  });

  it("blocks board item creation when a hostname resolves to a private address", async () => {
    const app = createApp({
      databaseFile: join(mkdtempSync(join(tmpdir(), "apitest-db-")), "board.db"),
      enableAuth: false,
      hostResolver: vi.fn().mockResolvedValue([
        {
          address: "127.0.0.1",
          family: 4
        }
      ])
    });

    const createBoardResponse = await request(app).post("/api/boards").send({
      name: "Upgrade Window"
    });
    expect(createBoardResponse.status).toBe(201);

    const createItemResponse = await request(app)
      .post(`/api/boards/${createBoardResponse.body.id}/items`)
      .send({
        source: {
          type: "http",
          name: "Blocked board HTTP",
          groupName: "security",
          url: "https://blocked.example.com/health",
          method: "GET",
          intervalSeconds: 30,
          timeoutMs: 2000,
          expectedStatusCodes: [200]
        }
      });

    expect(createItemResponse.status).toBe(403);
    expect(createItemResponse.body).toEqual({
      message: "Target is not allowed"
    });
  });

  it("writes audit logs for login, monitor changes, and developer tool usage", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db");
    const app = createApp({
      databaseFile,
      probeTransport: vi.fn().mockResolvedValue({
        statusCode: 200,
        durationMs: 25,
        body: { ok: true }
      })
    });
    const agent = request.agent(app);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"status":"ok"}', {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/json" }
        })
      )
    );

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    await agent.post("/api/monitors").send({
      type: "http",
      name: "Audited Monitor",
      groupName: "payments",
      url: "https://example.com/payments/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    await agent.post("/api/tools/request").send({
      type: "http",
      method: "GET",
      url: "https://example.com/health"
    });

    const database = createSchemaPool(databaseFile);
    const auditRows = (
      await database.query<{ action: string; outcome: string }>(
        "SELECT action, outcome FROM audit_logs ORDER BY created_at ASC, id ASC"
      )
    ).rows;

    expect(auditRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "auth.login", outcome: "success" }),
        expect.objectContaining({ action: "monitor.create", outcome: "success" }),
        expect.objectContaining({ action: "tools.request", outcome: "success" })
      ])
    );
    await database.end();
  });

  it("does not write a successful delete audit log for a missing monitor", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db");
    const app = createApp({ databaseFile });
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const deleteResponse = await agent.delete("/api/monitors/missing-monitor");
    expect(deleteResponse.status).toBe(404);

    const auditResponse = await agent.get("/api/audit-logs");
    expect(auditResponse.status).toBe(200);
    expect(auditResponse.body.logs).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "monitor.delete",
          target: "missing-monitor",
          outcome: "success"
        })
      ])
    );
  });

  it("returns audit logs for admin users and blocks viewers", async () => {
    const databaseFile = join(mkdtempSync(join(tmpdir(), "apitest-db-")), "monitor.db");
    const app = createApp({ databaseFile });
    const adminAgent = request.agent(app);

    await adminAgent.post("/api/auth/login").send({
      username: "admin",
      password: "123456"
    });

    const adminResponse = await adminAgent.get("/api/audit-logs");

    expect(adminResponse.status).toBe(200);
    expect(Array.isArray(adminResponse.body.logs)).toBe(true);
    expect(adminResponse.body.logs[0]).toEqual(
      expect.objectContaining({
        action: expect.any(String),
        outcome: expect.any(String)
      })
    );

    const viewerAgent = request.agent(app);
    await viewerAgent.post("/api/auth/login").send({
      username: "viewer",
      password: "123456"
    });

    const viewerResponse = await viewerAgent.get("/api/audit-logs");

    expect(viewerResponse.status).toBe(403);
    expect(viewerResponse.body).toEqual({
      message: "Admin role required"
    });
  });
});
