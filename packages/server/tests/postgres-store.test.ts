import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withPostgresTestDatabase, type PostgresTestContext } from "./helpers/postgres-test-db";
import { ensurePostgresSchema } from "../src/domain/postgres-schema";
import { MonitorStore, resolvePgPoolConfig } from "../src/domain/store";

describe("ensurePostgresSchema", () => {
  let context: PostgresTestContext;

  beforeAll(async () => {
    context = await withPostgresTestDatabase();
  });

  afterAll(async () => {
    await context.cleanup();
  });

  it("creates the required tables", async () => {
    await ensurePostgresSchema(context.pool);

    const result = await context.pool.query<{ table_name: string }>(
      `
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = current_schema()
        ORDER BY table_name ASC
      `
    );

    expect(result.rows.map((row) => row.table_name)).toEqual(
      expect.arrayContaining([
        "audit_logs",
        "board_items",
        "board_probe_results",
        "boards",
        "monitors",
        "probe_results",
        "sessions",
        "users"
      ])
    );
  });

  it("creates probe result indexes for recent-history lookups", async () => {
    await ensurePostgresSchema(context.pool);

    const result = await context.pool.query<{ indexname: string }>(
      `
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = current_schema()
        ORDER BY indexname ASC
      `
    );

    expect(result.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        "board_probe_results_board_item_started_at_idx",
        "probe_results_monitor_started_at_idx"
      ])
    );
  });

  it("enforces length constraints at the database layer", async () => {
    await ensurePostgresSchema(context.pool);

    await expect(
      context.pool.query(
        `
          INSERT INTO boards (id, name, created_at)
          VALUES ($1, $2, CURRENT_TIMESTAMP)
        `,
        ["board-too-long", "x".repeat(65)]
      )
    ).rejects.toThrow(/boards_name_length_check/);
  });

  it("prunes expired board probe results when new results are inserted", async () => {
    await ensurePostgresSchema(context.pool);
    const store = new MonitorStore({ pool: context.pool });

    await context.pool.query("INSERT INTO boards (id, name, created_at) VALUES ($1, $2, CURRENT_TIMESTAMP)", [
      "board-1",
      "Board 1"
    ]);
    await context.pool.query(
      "INSERT INTO board_items (id, board_id, source_json, created_at) VALUES ($1, $2, $3, CURRENT_TIMESTAMP)",
      [
        "item-1",
        "board-1",
        JSON.stringify({
          type: "http",
          name: "External health",
          groupName: "ops",
          url: "https://example.com/health",
          method: "GET",
          intervalSeconds: 60,
          timeoutMs: 5000,
          expectedStatusCodes: [200]
        })
      ]
    );
    await context.pool.query(
      "INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
      ["board_probe_retention_days", "1"]
    );
    await context.pool.query(
      `
        INSERT INTO board_probe_results (id, board_item_id, started_at, duration_ms, status)
        VALUES ($1, $2, NOW() - INTERVAL '3 days', $3, $4)
      `,
      ["board-probe-old", "item-1", 50, "success"]
    );

    await store.insertBoardProbeResult({
      id: "board-probe-new",
      boardItemId: "item-1",
      startedAt: new Date().toISOString(),
      durationMs: 30,
      status: "success"
    });

    const result = await context.pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM board_probe_results");
    expect(Number(result.rows[0]?.count ?? 0)).toBe(1);
  });

  it("builds pool configuration from environment overrides", () => {
    const env = {
      PG_POOL_MAX: "20",
      PG_POOL_IDLE_TIMEOUT_MS: "30000",
      PG_POOL_CONNECTION_TIMEOUT_MS: "5000",
      PG_STATEMENT_TIMEOUT_MS: "10000"
    };

    const config = resolvePgPoolConfig({
      connectionString: "postgres://postgres:postgres@127.0.0.1:5432/apitest",
      env,
      schema: "custom_schema",
      defaultMax: 10
    });

    expect(config).toEqual(
      expect.objectContaining({
        connectionString: "postgres://postgres:postgres@127.0.0.1:5432/apitest",
        options: expect.stringContaining("statement_timeout=10000"),
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000
      })
    );
  });

});

describe("MonitorStore dashboard query path", () => {
  it("builds dashboard data without loading raw monitor history rows", async () => {
    const pool = {
      query: vi.fn()
    };
    const store = Object.create(MonitorStore.prototype) as MonitorStore & {
      ready: Promise<void>;
      pool: typeof pool;
      getProbeResultsForMonitors: (monitorIds: string[]) => Promise<unknown>;
      listMonitorDefinitions: () => Promise<
        Array<{
          id: string;
          type: "http";
          name: string;
          groupName: string;
          enabled: boolean;
          url: string;
          method: "GET";
          followRedirects: boolean;
          intervalSeconds: number;
          timeoutMs: number;
          expectedStatusCodes: number[];
        }>
      >;
      listBoards: () => Promise<Array<{ id: string; name: string; createdAt: string; displayOrder: number | null }>>;
      listBoardItems: () => Promise<
        Array<{
          id: string;
          boardId: string;
          createdAt: string;
          source: { type: "monitor"; monitorId: string };
        }>
      >;
      getMonitorWarningWindowSize: () => Promise<number>;
      getMonitorProbeRetentionCutoff: () => Promise<string>;
      getLatestBoardProbeResults: (boardItemIds: string[]) => Promise<Map<string, null>>;
    };

    store.ready = Promise.resolve();
    store.pool = pool;
    store.listMonitorDefinitions = vi.fn().mockResolvedValue([
      {
        id: "dashboard-monitor-1",
        type: "http",
        name: "Dashboard API",
        groupName: "ops",
        enabled: true,
        url: "https://example.com/health",
        method: "GET",
        followRedirects: false,
        intervalSeconds: 60,
        timeoutMs: 5000,
        expectedStatusCodes: [200]
      }
    ]);
    store.listBoards = vi.fn().mockResolvedValue([
      {
        id: "board-1",
        name: "Primary Board",
        createdAt: "2026-03-26T00:00:00.000Z",
        displayOrder: null
      }
    ]);
    store.listBoardItems = vi.fn().mockResolvedValue([
      {
        id: "board-item-1",
        boardId: "board-1",
        createdAt: "2026-03-26T00:00:00.000Z",
        source: {
          type: "monitor",
          monitorId: "dashboard-monitor-1"
        }
      }
    ]);
    store.getMonitorWarningWindowSize = vi.fn().mockResolvedValue(5);
    store.getMonitorProbeRetentionCutoff = vi.fn().mockResolvedValue("2026-03-25T00:00:00.000Z");
    store.getLatestBoardProbeResults = vi.fn().mockResolvedValue(new Map([["board-item-1", null]]));

    vi.spyOn(store, "getProbeResultsForMonitors").mockRejectedValue(
      new Error("dashboard should not load raw monitor history")
    );

    pool.query.mockImplementation(async (sql: string) => {
      if (sql.includes("WITH ranked_results AS")) {
        return {
          rows: [
            {
              monitor_id: "dashboard-monitor-1",
              total_checks: "2",
              success_count: "2",
              average_latency_ms: "150",
              p50_latency_ms: 120,
              p95_latency_ms: 180,
              p99_latency_ms: 180,
              latest_status: "success",
              has_recent_failure: false
            }
          ]
        };
      }

      if (sql.includes("SELECT DISTINCT ON (monitor_id)")) {
        return {
          rows: [
            {
              id: "probe-1",
              monitor_id: "dashboard-monitor-1",
              started_at: "2026-03-26T00:01:00.000Z",
              duration_ms: 180,
              status: "success",
              status_code: 200,
              error_message: null,
              assertion_results_json: null
            }
          ]
        };
      }

      throw new Error(`unexpected query: ${sql}`);
    });

    await expect(store.getDashboard()).resolves.toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({
          totalMonitors: 1,
          averageSuccessRate: 100
        }),
        monitors: [
          expect.objectContaining({
            id: "dashboard-monitor-1",
            p95LatencyMs: 180
          })
        ],
        liveBoards: [
          expect.objectContaining({
            id: "board-1",
            totalItems: 1
          })
        ]
      })
    );

    expect(store.getProbeResultsForMonitors).not.toHaveBeenCalled();
  });
});
