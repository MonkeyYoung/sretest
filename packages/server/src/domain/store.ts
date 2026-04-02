import { createHash, randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { aggregateMonitorMetrics } from "./metrics.js";
import { ensurePostgresSchema } from "./postgres-schema.js";
import type {
  AuditLogEntry,
  ApiConsoleHistoryEntry,
  AuthUser,
  BoardDefinition,
  BoardDetail,
  BoardItemDefinition,
  BoardItemDetail,
  BoardItemSource,
  BoardProbeResult,
  BoardSummary,
  DashboardLiveBoard,
  DashboardLiveBoardItem,
  HttpMethod,
  HttpMonitorDefinition,
  MonitorDefinition,
  MonitorMetrics,
  PaginatedApiConsoleHistory,
  ProbeResult,
  ResponseAssertion,
  TcpMonitorDefinition,
  UserRole
} from "./types.js";
import { hashPassword, isPasswordHash, verifyPassword } from "../security/password.js";

const seedMonitors: MonitorDefinition[] = [
  {
    id: "catalog-api",
    type: "http",
    name: "Catalog Health",
    groupName: "commerce",
    enabled: true,
    url: "https://example.com/catalog/health",
    method: "GET",
    latencyWarningThresholdMs: 400,
    intervalSeconds: 60,
    timeoutMs: 5000,
    expectedStatusCodes: [200],
    responseAssertions: [
      {
        type: "json_path_equals",
        path: "status",
        expected: "ok"
      }
    ]
  },
  {
    id: "identity-api",
    type: "http",
    name: "Identity Session",
    groupName: "platform",
    enabled: true,
    url: "https://example.com/identity/session",
    method: "POST",
    latencyWarningThresholdMs: 300,
    intervalSeconds: 30,
    timeoutMs: 4000,
    expectedStatusCodes: [200, 204]
  }
];

const seedResults: ProbeResult[] = [
  {
    id: "seed-1",
    monitorId: "catalog-api",
    startedAt: "2026-03-18T12:00:00.000Z",
    durationMs: 180,
    status: "success",
    statusCode: 200
  },
  {
    id: "seed-2",
    monitorId: "catalog-api",
    startedAt: "2026-03-18T12:01:00.000Z",
    durationMs: 260,
    status: "success",
    statusCode: 200
  },
  {
    id: "seed-3",
    monitorId: "catalog-api",
    startedAt: "2026-03-18T12:02:00.000Z",
    durationMs: 430,
    status: "failure",
    statusCode: 503,
    errorMessage: "Service unavailable"
  },
  {
    id: "seed-4",
    monitorId: "identity-api",
    startedAt: "2026-03-18T12:00:00.000Z",
    durationMs: 120,
    status: "success",
    statusCode: 204
  },
  {
    id: "seed-5",
    monitorId: "identity-api",
    startedAt: "2026-03-18T12:00:30.000Z",
    durationMs: 140,
    status: "success",
    statusCode: 200
  }
];

const seedUsers: Array<AuthUser & { password: string }> = [
  {
    id: "user-admin",
    username: "admin",
    password: "123456",
    role: "admin"
  },
  {
    id: "user-viewer",
    username: "viewer",
    password: "123456",
    role: "viewer"
  }
];

type MonitorRow = {
  id: string;
  type: "http" | "tcp";
  name: string;
  normalized_name: string;
  group_name: string;
  enabled: boolean;
  url: string;
  host: string | null;
  port: number | null;
  method: HttpMethod;
  follow_redirects: boolean;
  latency_warning_threshold_ms: number | null;
  interval_seconds: number;
  timeout_ms: number;
  headers_json: string | null;
  body: string | null;
  expected_status_codes_json: string;
  response_assertions_json: string | null;
  created_at: string | Date;
};

type ProbeResultRow = {
  id: string;
  monitor_id: string;
  started_at: string | Date;
  duration_ms: number;
  status: ProbeResult["status"];
  status_code: number | null;
  error_message: string | null;
  assertion_results_json: string | null;
};

type MonitorAggregateRow = {
  monitor_id: string;
  total_checks: string;
  success_count: string;
  average_latency_ms: string | number | null;
  p50_latency_ms: number | null;
  p95_latency_ms: number | null;
  p99_latency_ms: number | null;
  latest_status: ProbeResult["status"] | null;
  latest_duration_ms: number | null;
  has_recent_failure: boolean | null;
};

type UserRow = {
  id: string;
  username: string;
  normalized_username: string;
  password: string;
  role: UserRole;
};

type SessionUserRow = UserRow & {
  session_expires_at: string | Date;
  session_created_at: string | Date;
};

type AuditLogRow = {
  id: string;
  user_id: string | null;
  username: string | null;
  action: string;
  target: string | null;
  outcome: AuditLogEntry["outcome"];
  ip_address: string | null;
  details_json: string | null;
  created_at: string | Date;
};

type BoardRow = {
  id: string;
  name: string;
  display_order: number | null;
  created_at: string | Date;
};

type BoardItemRow = {
  id: string;
  board_id: string;
  source_json: string;
  created_at: string | Date;
};

type BoardProbeResultRow = {
  id: string;
  board_item_id: string;
  started_at: string | Date;
  duration_ms: number;
  status: BoardProbeResult["status"];
  status_code: number | null;
  error_message: string | null;
  assertion_results_json: string | null;
};

type ApiConsoleHistoryRow = {
  id: string;
  user_id: string;
  type: "http" | "tcp";
  request_json: string;
  response_json: string;
  created_at: string | Date;
};

type AppSettingRow = {
  key: string;
  value: string;
};

type BoardUpsertInput = {
  name: string;
};

type MonitorStoreOptions = {
  databaseFile?: string;
  databaseUrl?: string;
  pool?: Pool;
};

const poolRegistry = new Map<string, Pool>();
const adminPoolRegistry = new Map<string, Pool>();

export const MAX_MONITORS = 200;
export const MAX_BOARDS = 20;
export const MAX_BOARD_ITEMS = 25;
export const MIN_MONITOR_INTERVAL_SECONDS = 10;
export const MIN_MONITOR_TIMEOUT_MS = 500;
export const MAX_MONITOR_TIMEOUT_MS = 30000;
export const MONITOR_PROBE_RETENTION_DAYS_SETTING = "monitor_probe_retention_days";
export const BOARD_PROBE_RETENTION_DAYS_SETTING = "board_probe_retention_days";
export const API_CONSOLE_HISTORY_RETENTION_DAYS_SETTING = "api_console_history_retention_days";
export const MONITOR_WARNING_WINDOW_SIZE_SETTING = "monitor_warning_window_size";
const DEFAULT_MONITOR_PROBE_RETENTION_DAYS = 7;
const DEFAULT_BOARD_PROBE_RETENTION_DAYS = 7;
const DEFAULT_API_CONSOLE_HISTORY_RETENTION_DAYS = 7;
const DEFAULT_MONITOR_WARNING_WINDOW_SIZE = 5;

type PoolConfigInput = {
  connectionString: string;
  schema?: string | null;
  defaultMax: number;
  env?: Record<string, string | undefined> | NodeJS.ProcessEnv;
};

export function resolvePgPoolConfig({ connectionString, schema, defaultMax, env = process.env }: PoolConfigInput) {
  const max = parsePositiveInt(env.PG_POOL_MAX, defaultMax);
  const idleTimeoutMillis = parsePositiveInt(env.PG_POOL_IDLE_TIMEOUT_MS);
  const connectionTimeoutMillis = parsePositiveInt(env.PG_POOL_CONNECTION_TIMEOUT_MS);
  const statementTimeoutMs = parsePositiveInt(env.PG_STATEMENT_TIMEOUT_MS);
  const optionParts: string[] = [];

  if (schema) {
    optionParts.push(`-c search_path=${schema},public`);
  }

  if (statementTimeoutMs) {
    optionParts.push(`-c statement_timeout=${statementTimeoutMs}`);
  }

  return {
    connectionString,
    ...(optionParts.length > 0 ? { options: optionParts.join(" ") } : {}),
    max,
    ...(idleTimeoutMillis ? { idleTimeoutMillis } : {}),
    ...(connectionTimeoutMillis ? { connectionTimeoutMillis } : {})
  };
}

export class DuplicateMonitorNameError extends Error {
  constructor(name: string) {
    super(`Monitor name "${name}" already exists`);
    this.name = "DuplicateMonitorNameError";
  }
}

export class MonitorLimitExceededError extends Error {
  constructor(limit: number) {
    super(`Monitor limit reached (${limit})`);
    this.name = "MonitorLimitExceededError";
  }
}

export class BoardLimitExceededError extends Error {
  constructor(limit: number) {
    super(`Board limit reached (${limit})`);
    this.name = "BoardLimitExceededError";
  }
}

export class BoardItemLimitExceededError extends Error {
  constructor(limit: number) {
    super(`Board item limit reached (${limit})`);
    this.name = "BoardItemLimitExceededError";
  }
}

export class MonitorStore {
  private readonly pool: Pool;

  private readonly adminPool: Pool | null;

  private readonly ownsPool: boolean;

  private readonly ready: Promise<void>;

  constructor({ databaseFile, databaseUrl, pool }: MonitorStoreOptions = {}) {
    if (pool) {
      this.pool = pool;
      this.adminPool = null;
      this.ownsPool = false;
    } else {
      const connectionString = databaseUrl ?? defaultDatabaseUrl();
      const schema = databaseFile ? schemaNameFromFile(databaseFile) : null;
      const poolKey = `${connectionString}::${schema ?? "public"}`;
      const existingPool = poolRegistry.get(poolKey);
      if (existingPool) {
        this.pool = existingPool;
      } else {
        this.pool = new Pool(resolvePgPoolConfig({ connectionString, schema, defaultMax: schema ? 5 : 10 }));
        poolRegistry.set(poolKey, this.pool);
      }

      if (schema) {
        const existingAdminPool = adminPoolRegistry.get(connectionString);
        if (existingAdminPool) {
          this.adminPool = existingAdminPool;
        } else {
          this.adminPool = new Pool({ connectionString, max: 2 });
          adminPoolRegistry.set(connectionString, this.adminPool);
        }
      } else {
        this.adminPool = null;
      }

      this.ownsPool = false;
    }

    this.ready = this.initialize(databaseFile);
  }

  async close() {
    await this.ready;
    if (this.ownsPool) {
      await this.pool.end();
      if (this.adminPool) {
        await this.adminPool.end();
      }
    }
  }

  async waitUntilReady() {
    await this.ready;
  }

  async ping() {
    await this.ready;
    await this.pool.query("SELECT 1");
  }

  async listMonitors(): Promise<Array<MonitorDefinition & MonitorMetrics & { address: string }>> {
    await this.ready;
    const monitorDefinitions = await this.listMonitorDefinitions();
    const warningWindowSize = await this.getMonitorWarningWindowSize();
    const monitorMetrics = await this.getAggregatedMonitorMetrics(monitorDefinitions, warningWindowSize);

    return monitorDefinitions.map((monitor) => ({
      ...monitor,
      address: getMonitorAddress(monitor),
      ...applyMonitorEnabledState(monitor, monitorMetrics.get(monitor.id) ?? emptyMonitorMetrics())
    }));
  }

  async listMonitorDefinitions(): Promise<MonitorDefinition[]> {
    await this.ready;
    const result = await this.pool.query<MonitorRow>(
      "SELECT * FROM monitors ORDER BY created_at DESC, id DESC"
    );
    return result.rows.map((row) => this.mapMonitorRow(row));
  }

  async getMonitor(id: string) {
    await this.ready;
    const row = await this.pool.query<MonitorRow>("SELECT * FROM monitors WHERE id = $1", [id]);
    const monitor = row.rows[0] ? this.mapMonitorRow(row.rows[0]) : null;
    if (!monitor) {
      return null;
    }

    const results = await this.getResultsForMonitor(id);
    const warningWindowSize = await this.getMonitorWarningWindowSize();
    return {
      ...monitor,
      address: getMonitorAddress(monitor),
      metrics: applyMonitorEnabledState(
        monitor,
        aggregateMonitorMetrics(
          results,
          warningWindowSize,
          monitor.type === "http" ? monitor.latencyWarningThresholdMs : undefined
        )
      ),
      recentResults: results
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, 20)
    };
  }

  async getMonitorWithRecentResults(
    id: string,
    page = 1,
    pageSize = 20,
    sortBy: "startedAt" | "durationMs" = "startedAt",
    sortDirection: "asc" | "desc" = "desc"
  ) {
    await this.ready;
    const row = await this.pool.query<MonitorRow>("SELECT * FROM monitors WHERE id = $1", [id]);
    const monitor = row.rows[0] ? this.mapMonitorRow(row.rows[0]) : null;
    if (!monitor) {
      return null;
    }

    const allResults = await this.getResultsForMonitor(id);
    const warningWindowSize = await this.getMonitorWarningWindowSize();
    const sortedResults = [...allResults].sort((left, right) => {
      const direction = sortDirection === "asc" ? 1 : -1;
      if (sortBy === "durationMs") {
        return (left.durationMs - right.durationMs) * direction || left.startedAt.localeCompare(right.startedAt) * direction;
      }

      return left.startedAt.localeCompare(right.startedAt) * direction || (left.durationMs - right.durationMs) * direction;
    });
    const normalizedPage = Math.max(1, page);
    const normalizedPageSize = Math.max(1, pageSize);
    const startIndex = (normalizedPage - 1) * normalizedPageSize;

    return {
      ...monitor,
      address: getMonitorAddress(monitor),
      metrics: applyMonitorEnabledState(
        monitor,
        aggregateMonitorMetrics(
          allResults,
          warningWindowSize,
          monitor.type === "http" ? monitor.latencyWarningThresholdMs : undefined
        )
      ),
      recentResults: sortedResults.slice(startIndex, startIndex + normalizedPageSize),
      recentResultsPage: {
        page: normalizedPage,
        pageSize: normalizedPageSize,
        total: sortedResults.length
      },
      recentResultsSort: {
        field: sortBy,
        direction: sortDirection
      }
    };
  }

  async addMonitor(input: Omit<MonitorDefinition, "id">) {
    await this.ready;
    if ((await this.countMonitors()) >= MAX_MONITORS) {
      throw new MonitorLimitExceededError(MAX_MONITORS);
    }

    const normalizedName = normalizeMonitorName(input.name);
    const existingMonitor = await this.pool.query<{ id: string }>(
      "SELECT id FROM monitors WHERE normalized_name = $1",
      [normalizedName]
    );

    if (existingMonitor.rows[0]) {
      throw new DuplicateMonitorNameError(input.name.trim());
    }

    const id = await this.createUniqueId(input.name);
    const monitor: MonitorDefinition =
      input.type === "tcp"
        ? createTcpMonitorDefinition(id, input as Omit<TcpMonitorDefinition, "id">)
        : createHttpMonitorDefinition(id, input as Omit<HttpMonitorDefinition, "id">);

    await this.pool.query(
      `
        INSERT INTO monitors (
          id,
          type,
          name,
          normalized_name,
          group_name,
          enabled,
          url,
          host,
          port,
          method,
          follow_redirects,
          latency_warning_threshold_ms,
          interval_seconds,
          timeout_ms,
          headers_json,
          body,
          expected_status_codes_json,
          response_assertions_json
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
      `,
      [
        monitor.id,
        monitor.type,
        monitor.name,
        normalizedName,
        monitor.groupName,
        monitor.enabled,
        getMonitorAddress(monitor),
        monitor.type === "tcp" ? monitor.host : null,
        monitor.type === "tcp" ? monitor.port : null,
        monitor.type === "http" ? monitor.method : "GET",
        monitor.type === "http" ? monitor.followRedirects ?? false : false,
        monitor.type === "http" ? monitor.latencyWarningThresholdMs ?? null : null,
        monitor.intervalSeconds,
        monitor.timeoutMs,
        stringifyNullableJson(monitor.type === "http" ? monitor.headers : undefined),
        monitor.type === "http" ? monitor.body ?? null : null,
        JSON.stringify(monitor.type === "http" ? monitor.expectedStatusCodes : []),
        stringifyNullableJson(monitor.type === "http" ? monitor.responseAssertions : undefined)
      ]
    );

    return monitor;
  }

  async updateMonitor(id: string, input: Omit<MonitorDefinition, "id">) {
    await this.ready;
    const existingMonitor = await this.pool.query<{ id: string; name: string }>(
      "SELECT id, name FROM monitors WHERE id = $1",
      [id]
    );

    if (!existingMonitor.rows[0]) {
      return null;
    }

    const normalizedName = normalizeMonitorName(input.name);
    const duplicateMonitor = await this.pool.query<{ id: string }>(
      "SELECT id FROM monitors WHERE normalized_name = $1 AND id != $2",
      [normalizedName, id]
    );

    if (duplicateMonitor.rows[0]) {
      throw new DuplicateMonitorNameError(input.name.trim());
    }

    const monitor: MonitorDefinition =
      input.type === "tcp"
        ? createTcpMonitorDefinition(id, input as Omit<TcpMonitorDefinition, "id">)
        : createHttpMonitorDefinition(id, input as Omit<HttpMonitorDefinition, "id">);

    await this.pool.query(
      `
        UPDATE monitors
        SET
          name = $1,
          normalized_name = $2,
          group_name = $3,
          enabled = $4,
          type = $5,
          url = $6,
          host = $7,
          port = $8,
          method = $9,
          follow_redirects = $10,
          latency_warning_threshold_ms = $11,
          interval_seconds = $12,
          timeout_ms = $13,
          headers_json = $14,
          body = $15,
          expected_status_codes_json = $16,
          response_assertions_json = $17
        WHERE id = $18
      `,
      [
        monitor.name,
        normalizedName,
        monitor.groupName,
        monitor.enabled,
        monitor.type,
        getMonitorAddress(monitor),
        monitor.type === "tcp" ? monitor.host : null,
        monitor.type === "tcp" ? monitor.port : null,
        monitor.type === "http" ? monitor.method : "GET",
        monitor.type === "http" ? monitor.followRedirects ?? false : false,
        monitor.type === "http" ? monitor.latencyWarningThresholdMs ?? null : null,
        monitor.intervalSeconds,
        monitor.timeoutMs,
        stringifyNullableJson(monitor.type === "http" ? monitor.headers : undefined),
        monitor.type === "http" ? monitor.body ?? null : null,
        JSON.stringify(monitor.type === "http" ? monitor.expectedStatusCodes : []),
        stringifyNullableJson(monitor.type === "http" ? monitor.responseAssertions : undefined),
        id
      ]
    );

    return monitor;
  }

  async setMonitorEnabled(id: string, enabled: boolean) {
    await this.ready;
    const row = await this.pool.query<MonitorRow>(
      "UPDATE monitors SET enabled = $2 WHERE id = $1 RETURNING *",
      [id, enabled]
    );

    return row.rows[0] ? this.mapMonitorRow(row.rows[0]) : null;
  }

  async deleteMonitor(id: string) {
    await this.ready;
    const result = await this.pool.query("DELETE FROM monitors WHERE id = $1", [id]);
    return (result.rowCount ?? 0) > 0;
  }

  async createBoard(input: BoardUpsertInput): Promise<BoardDefinition | null> {
    await this.ready;
    const name = input.name.trim();
    if (!name) {
      return null;
    }

    const boardCount = await this.countBoards();
    if (boardCount >= MAX_BOARDS) {
      throw new BoardLimitExceededError(MAX_BOARDS);
    }

    const board: BoardDefinition = {
      id: randomUUID(),
      name,
      createdAt: new Date().toISOString(),
      displayOrder: (await this.hasManualBoardOrder()) ? boardCount : null
    };

    await this.pool.query("INSERT INTO boards (id, name, display_order, created_at) VALUES ($1, $2, $3, $4)", [
      board.id,
      board.name,
      board.displayOrder,
      board.createdAt
    ]);

    return board;
  }

  async updateBoard(id: string, input: BoardUpsertInput): Promise<BoardDefinition | null> {
    await this.ready;
    const name = input.name.trim();
    if (!name) {
      return null;
    }

    const existingBoard = await this.getBoardRecord(id);
    if (!existingBoard) {
      return null;
    }

    await this.pool.query("UPDATE boards SET name = $1 WHERE id = $2", [name, id]);
    return {
      ...existingBoard,
      name
    };
  }

  async reorderBoards(orderedIds: string[]): Promise<BoardDefinition[]> {
    await this.ready;
    const boards = await this.listBoards();
    if (boards.length === 0) {
      return [];
    }

    const knownBoardIds = new Set(boards.map((board) => board.id));
    const nextOrder = orderedIds.filter((id) => knownBoardIds.has(id));
    const remainingIds = boards.map((board) => board.id).filter((id) => !nextOrder.includes(id));
    const finalOrder = [...nextOrder, ...remainingIds];

    await Promise.all(
      finalOrder.map((id, index) =>
        this.pool.query("UPDATE boards SET display_order = $1 WHERE id = $2", [index, id])
      )
    );

    return this.listBoards();
  }

  async resetBoardOrder(): Promise<BoardDefinition[]> {
    await this.ready;
    await this.pool.query("UPDATE boards SET display_order = NULL");
    return this.listBoards();
  }

  async deleteBoard(id: string) {
    await this.ready;
    const result = await this.pool.query("DELETE FROM boards WHERE id = $1", [id]);
    return (result.rowCount ?? 0) > 0;
  }

  async listBoards(): Promise<BoardDefinition[]> {
    await this.ready;
    const result = await this.pool.query<BoardRow>(
      "SELECT * FROM boards ORDER BY display_order ASC NULLS LAST, created_at ASC, id ASC"
    );
    return result.rows.map((row) => this.mapBoardRow(row));
  }

  async listBoardSummaries(): Promise<BoardSummary[]> {
    await this.ready;
    const boards = await this.listBoards();
    if (boards.length === 0) {
      return [];
    }

    const monitorStatuses = new Map(
      (await this.listMonitors()).map((monitor) => [monitor.id, monitor.displayStatus] as const)
    );
    const boardItems = await this.listBoardItems();
    const latestProbeResults = await this.getLatestBoardProbeResults(boardItems.map((item) => item.id));

    return boards.map((board) => {
      const items = boardItems.filter((item) => item.boardId === board.id);
      const healthyItems = items.reduce((count, item) => {
        if (item.source.type === "monitor") {
          return monitorStatuses.get(item.source.monitorId) === "success" ? count + 1 : count;
        }

        return latestProbeResults.get(item.id)?.status === "success" ? count + 1 : count;
      }, 0);

      return {
        ...board,
        totalItems: items.length,
        healthyItems
      };
    });
  }

  async listBoardItems(): Promise<BoardItemDefinition[]> {
    await this.ready;
    const result = await this.pool.query<BoardItemRow>(
      "SELECT * FROM board_items ORDER BY created_at ASC, id ASC"
    );
    return result.rows
      .map((row) => this.mapBoardItemRow(row))
      .filter((item): item is BoardItemDefinition => item !== null);
  }

  async addBoardItem(boardId: string, input: Pick<BoardItemDefinition, "source">): Promise<BoardItemDefinition | null> {
    await this.ready;
    const board = await this.getBoardRecord(boardId);
    if (!board) {
      return null;
    }

    if ((await this.countBoardItems(boardId)) >= MAX_BOARD_ITEMS) {
      throw new BoardItemLimitExceededError(MAX_BOARD_ITEMS);
    }

    const source = await this.normalizeBoardItemSource(input.source);
    if (!source) {
      return null;
    }

    const item: BoardItemDefinition = {
      id: randomUUID(),
      boardId,
      source,
      createdAt: new Date().toISOString()
    };

    await this.pool.query(
      "INSERT INTO board_items (id, board_id, source_json, created_at) VALUES ($1, $2, $3, $4)",
      [item.id, item.boardId, JSON.stringify(item.source), item.createdAt]
    );

    return item;
  }

  async deleteBoardItem(boardId: string, itemId: string) {
    await this.ready;
    const result = await this.pool.query("DELETE FROM board_items WHERE id = $1 AND board_id = $2", [
      itemId,
      boardId
    ]);
    return (result.rowCount ?? 0) > 0;
  }

  async countMonitors() {
    await this.ready;
    const row = await this.pool.query<{ count: string }>("SELECT COUNT(*)::text as count FROM monitors");
    return Number(row.rows[0]?.count ?? 0);
  }

  async countBoards() {
    await this.ready;
    const row = await this.pool.query<{ count: string }>("SELECT COUNT(*)::text as count FROM boards");
    return Number(row.rows[0]?.count ?? 0);
  }

  async countBoardItems(boardId: string) {
    await this.ready;
    const row = await this.pool.query<{ count: string }>(
      "SELECT COUNT(*)::text as count FROM board_items WHERE board_id = $1",
      [boardId]
    );
    return Number(row.rows[0]?.count ?? 0);
  }

  async hasManualBoardOrder() {
    await this.ready;
    const row = await this.pool.query<{ count: string }>(
      "SELECT COUNT(*)::text as count FROM boards WHERE display_order IS NOT NULL"
    );
    return Number(row.rows[0]?.count ?? 0) > 0;
  }

  async insertBoardProbeResult(result: BoardProbeResult) {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO board_probe_results (
          id,
          board_item_id,
          started_at,
          duration_ms,
          status,
          status_code,
          error_message,
          assertion_results_json
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [
        result.id,
        result.boardItemId,
        result.startedAt,
        result.durationMs,
        result.status,
        result.statusCode ?? null,
        result.errorMessage ?? null,
        stringifyNullableJson(result.assertionResults)
      ]
    );

    await this.pruneBoardProbeResults();

    return result;
  }

  async getBoardProbeResults(boardItemId: string): Promise<BoardProbeResult[]> {
    await this.ready;
    const cutoff = await this.getBoardProbeRetentionCutoff();
    const rows = await this.pool.query<BoardProbeResultRow>(
      "SELECT * FROM board_probe_results WHERE board_item_id = $1 AND started_at >= $2 ORDER BY started_at ASC, id ASC",
      [boardItemId, cutoff]
    );
    return rows.rows.map((row) => this.mapBoardProbeResultRow(row));
  }

  async getBoardDetail(id: string): Promise<BoardDetail | null> {
    await this.ready;
    const board = await this.getBoardRecord(id);
    if (!board) {
      return null;
    }

    const items = await this.listBoardItemsForBoard(id);
    const boardItemIds = items.map((item) => item.id);
    const nonMonitorItemIds = items.filter((item) => item.source.type !== "monitor").map((item) => item.id);
    const latestProbeResults = await this.getLatestBoardProbeResults(boardItemIds);
    const recentProbeResults = await this.getRecentBoardProbeResults(nonMonitorItemIds, 20);
    const monitorSnapshots = await this.getMonitorSnapshots(
      items.flatMap((item) => (item.source.type === "monitor" ? [item.source.monitorId] : []))
    );
    const warningWindowSize = await this.getMonitorWarningWindowSize();

    const detailedItems = items.map((item): BoardItemDetail => {
      if (item.source.type === "monitor") {
        const monitorSnapshot = monitorSnapshots.get(item.source.monitorId) ?? null;

        return {
          ...item,
          monitorSnapshot,
          latestMonitorMetrics: monitorSnapshot?.metrics ?? null,
          latestMonitorResult: monitorSnapshot?.recentResults[0] ?? null,
          latestProbeResult: null
        };
      }

      const itemRecentProbeResults = recentProbeResults.get(item.id) ?? [];

      return {
        ...item,
        monitorSnapshot: null,
        latestMonitorMetrics: null,
        latestMonitorResult: null,
        latestProbeResult: latestProbeResults.get(item.id) ?? itemRecentProbeResults[0] ?? null,
        recentProbeResults: itemRecentProbeResults,
        probeMetrics: aggregateMonitorMetrics(
          itemRecentProbeResults.map((result) => ({
            ...result,
            monitorId: item.id
          })),
          warningWindowSize
        )
      };
    });

    return {
      ...board,
      items: detailedItems
    };
  }

  async getBoardItemDetail(boardId: string, itemId: string) {
    await this.ready;
    const board = await this.getBoardDetail(boardId);
    if (!board) {
      return null;
    }

    return board.items.find((item) => item.id === itemId) ?? null;
  }

  async insertProbeResult(result: ProbeResult) {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO probe_results (
          id,
          monitor_id,
          started_at,
          duration_ms,
          status,
          status_code,
          error_message,
          assertion_results_json
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [
        result.id,
        result.monitorId,
        result.startedAt,
        result.durationMs,
        result.status,
        result.statusCode ?? null,
        result.errorMessage ?? null,
        stringifyNullableJson(result.assertionResults)
      ]
    );

    await this.pruneMonitorProbeResults();
  }

  async getResultsForMonitor(monitorId: string): Promise<ProbeResult[]> {
    await this.ready;
    const cutoff = await this.getMonitorProbeRetentionCutoff();
    const rows = await this.pool.query<ProbeResultRow>(
      "SELECT * FROM probe_results WHERE monitor_id = $1 AND started_at >= $2 ORDER BY started_at ASC, id ASC",
      [monitorId, cutoff]
    );
    return rows.rows.map((row) => this.mapProbeResultRow(row));
  }

  async getDashboard() {
    await this.ready;
    const [monitorSummaries, liveBoards] = await Promise.all([
      this.listMonitors().then((monitors) => monitors.filter((monitor) => monitor.enabled)),
      this.listDashboardLiveBoards()
    ]);
    const averageSuccessRate =
      monitorSummaries.reduce((sum, monitor) => sum + monitor.successRate, 0) /
      Math.max(monitorSummaries.length, 1);
    const averageP95Latency =
      monitorSummaries.reduce((sum, monitor) => sum + monitor.p95LatencyMs, 0) /
      Math.max(monitorSummaries.length, 1);

    return {
      summary: {
        totalMonitors: monitorSummaries.length,
        degradedMonitors: monitorSummaries.filter((item) => item.displayStatus === "failure" || item.displayStatus === "warning").length,
        averageSuccessRate: Number(averageSuccessRate.toFixed(2)),
        averageP95LatencyMs: Number(averageP95Latency.toFixed(2))
      },
      monitors: monitorSummaries,
      liveBoards
    };
  }

  async listDashboardLiveBoards(): Promise<DashboardLiveBoard[]> {
    await this.ready;
    const [boards, boardItems, monitorDefinitions, warningWindowSize] = await Promise.all([
      this.listBoards(),
      this.listBoardItems(),
      this.listMonitorDefinitions(),
      this.getMonitorWarningWindowSize()
    ]);
    const [monitorMetrics, latestMonitorResults, latestProbeResults] = await Promise.all([
      this.getAggregatedMonitorMetrics(monitorDefinitions, warningWindowSize),
      this.getLatestProbeResultsForMonitors(monitorDefinitions.map((monitor) => monitor.id)),
      this.getLatestBoardProbeResults(boardItems.map((item) => item.id))
    ]);

    if (boards.length === 0) {
      return [];
    }

    const monitorMap = new Map(monitorDefinitions.map((monitor) => [monitor.id, monitor] as const));
    const boardItemsByBoardId = new Map<string, BoardItemDefinition[]>();

    for (const item of boardItems) {
      const items = boardItemsByBoardId.get(item.boardId) ?? [];
      items.push(item);
      boardItemsByBoardId.set(item.boardId, items);
    }

    return sortDashboardLiveBoards(
      boards.map((board) => {
        const items = (boardItemsByBoardId.get(board.id) ?? [])
          .map<DashboardLiveBoardItem>((item) => {
            if (item.source.type === "monitor") {
              const monitor = monitorMap.get(item.source.monitorId);
              const latestResult = monitor ? latestMonitorResults.get(monitor.id) ?? null : null;
              const metrics = monitor ? applyMonitorEnabledState(monitor, monitorMetrics.get(monitor.id) ?? emptyMonitorMetrics()) : null;
              const status = metrics?.displayStatus ?? latestResult?.status ?? "unknown";

              return {
                id: item.id,
                title: monitor?.name ?? item.source.monitorId,
                sourceKind: "monitor",
                groupName: monitor?.groupName ?? null,
                addressLine: monitor ? getMonitorAddress(monitor) : null,
                createdAt: item.createdAt,
                durationMs: latestResult?.durationMs ?? null,
                errorMessage: latestResult?.errorMessage ?? null,
                intervalSeconds: monitor?.intervalSeconds ?? 60,
                startedAt: latestResult?.startedAt ?? null,
                status,
                rank: statusRank(status)
              };
            }

            const latestResult = latestProbeResults.get(item.id) ?? null;
            const status = latestResult?.status ?? "unknown";
            return {
              id: item.id,
              title: item.source.name,
              sourceKind: item.source.type,
              groupName: item.source.groupName,
              addressLine: item.source.type === "http" ? item.source.url : `${item.source.host}:${item.source.port}`,
              createdAt: item.createdAt,
              durationMs: latestResult?.durationMs ?? null,
              errorMessage: latestResult?.errorMessage ?? null,
              intervalSeconds: item.source.intervalSeconds,
              startedAt: latestResult?.startedAt ?? null,
              status,
              rank: statusRank(status)
            };
          })
          .sort(compareDashboardLiveBoardItems);

        return {
          ...board,
          rotationAnchorAt:
            items
              .map((item) => Date.parse(item.createdAt))
              .filter((value) => !Number.isNaN(value))
              .sort((left, right) => left - right)
              .map((value) => new Date(value).toISOString())[0] ?? board.createdAt,
          totalItems: items.length,
          healthyItems: items.filter((item) => item.status === "success").length,
          rank: items.length === 0 ? statusRank("unknown") : Math.min(...items.map((item) => item.rank)),
          items
        };
      })
    );
  }

  async getLatestProbeActivity() {
    await this.ready;
    const [monitorRow, boardRow, successfulMonitorRow, successfulBoardRow] = await Promise.all([
      this.pool.query<{ value: string | Date | null }>("SELECT MAX(started_at) as value FROM probe_results"),
      this.pool.query<{ value: string | Date | null }>("SELECT MAX(started_at) as value FROM board_probe_results"),
      this.pool.query<{ value: string | Date | null }>("SELECT MAX(started_at) as value FROM probe_results WHERE status = 'success'"),
      this.pool.query<{ value: string | Date | null }>(
        "SELECT MAX(started_at) as value FROM board_probe_results WHERE status = 'success'"
      )
    ]);

    return {
      latestProbeAt: maxTimestamp(monitorRow.rows[0]?.value, boardRow.rows[0]?.value),
      latestSuccessfulProbeAt: maxTimestamp(successfulMonitorRow.rows[0]?.value, successfulBoardRow.rows[0]?.value)
    };
  }

  async authenticateUser(username: string, password: string): Promise<AuthUser | null> {
    await this.ready;
    const normalizedUsername = username.trim().toLowerCase();
    const row = await this.pool.query<UserRow>(
      "SELECT id, username, normalized_username, password, role FROM users WHERE normalized_username = $1",
      [normalizedUsername]
    );
    const userRow = row.rows[0];

    if (!userRow || !verifyPassword(password, userRow.password)) {
      return null;
    }

    if (!isPasswordHash(userRow.password)) {
      const upgradedHash = hashPassword(password);
      await this.pool.query("UPDATE users SET password = $1 WHERE id = $2", [upgradedHash, userRow.id]);
    }

    return this.mapUserRow(userRow);
  }

  async createSession(userId: string, expiresAt: string) {
    await this.ready;
    const sessionId = randomUUID();
    await this.pool.query(
      "INSERT INTO sessions (id, user_id, expires_at, last_seen_at) VALUES ($1, $2, $3, $4)",
      [sessionId, userId, expiresAt, new Date().toISOString()]
    );
    return sessionId;
  }

  async getUserBySessionId(sessionId: string, nextExpiresAt?: string, now = new Date()) {
    await this.ready;
    const row = await this.pool.query<SessionUserRow>(
      `
        SELECT
          users.id,
          users.username,
          users.normalized_username,
          users.password,
          users.role,
          sessions.expires_at as session_expires_at,
          sessions.created_at as session_created_at
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.id = $1
      `,
      [sessionId]
    );
    const userRow = row.rows[0];

    if (!userRow) {
      return null;
    }

    const nowMs = now.getTime();
    const expiresAtMs = new Date(userRow.session_expires_at).getTime();
    const createdAtMs = new Date(userRow.session_created_at).getTime();

    if (
      Number.isNaN(expiresAtMs) ||
      Number.isNaN(createdAtMs) ||
      expiresAtMs <= nowMs ||
      createdAtMs + 24 * 60 * 60 * 1000 <= nowMs
    ) {
      await this.deleteSession(sessionId);
      return null;
    }

    if (nextExpiresAt) {
      await this.pool.query("UPDATE sessions SET expires_at = $1, last_seen_at = $2 WHERE id = $3", [
        nextExpiresAt,
        now.toISOString(),
        sessionId
      ]);
    }

    return this.mapUserRow(userRow);
  }

  async deleteSession(sessionId: string) {
    await this.ready;
    await this.pool.query("DELETE FROM sessions WHERE id = $1", [sessionId]);
  }

  async insertAuditLog(entry: Omit<AuditLogEntry, "id">) {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO audit_logs (
          id,
          user_id,
          username,
          action,
          target,
          outcome,
          ip_address,
          details_json,
          created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        randomUUID(),
        entry.userId ?? null,
        entry.username ?? null,
        entry.action,
        entry.target ?? null,
        entry.outcome,
        entry.ipAddress ?? null,
        stringifyNullableJson(entry.details),
        entry.createdAt
      ]
    );
  }

  async listAuditLogs(limit = 200): Promise<AuditLogEntry[]> {
    await this.ready;
    const rows = await this.pool.query<AuditLogRow>(
      `
        SELECT id, user_id, username, action, target, outcome, ip_address, details_json, created_at
        FROM audit_logs
        ORDER BY created_at DESC, id DESC
        LIMIT $1
      `,
      [limit]
    );
    return rows.rows.map((row) => ({
      id: row.id,
      userId: row.user_id ?? undefined,
      username: row.username ?? undefined,
      action: row.action,
      target: row.target ?? undefined,
      outcome: row.outcome,
      ipAddress: row.ip_address ?? undefined,
      details: parseOptionalJson<Record<string, unknown>>(row.details_json),
      createdAt: toIsoString(row.created_at)
    }));
  }

  async insertApiConsoleHistory(userId: string, type: "http" | "tcp", request: Record<string, unknown>, response: Record<string, unknown>) {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO api_console_history (id, user_id, type, request_json, response_json, created_at)
        VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [randomUUID(), userId, type, JSON.stringify(request), JSON.stringify(response), new Date().toISOString()]
    );
    await this.pruneApiConsoleHistory();
  }

  async listApiConsoleHistory(userId: string, page = 1, pageSize = 5): Promise<PaginatedApiConsoleHistory> {
    await this.ready;
    const cutoff = await this.getApiConsoleHistoryRetentionCutoff();
    const normalizedPage = Math.max(1, page);
    const normalizedPageSize = Math.max(1, pageSize);
    const offset = (normalizedPage - 1) * normalizedPageSize;
    const totalRow = await this.pool.query<{ count: string }>(
      "SELECT COUNT(*)::text as count FROM api_console_history WHERE user_id = $1 AND created_at >= $2",
      [userId, cutoff]
    );
    const rows = await this.pool.query<ApiConsoleHistoryRow>(
      `
        SELECT id, user_id, type, request_json, response_json, created_at
        FROM api_console_history
        WHERE user_id = $1 AND created_at >= $2
        ORDER BY created_at DESC, id DESC
        LIMIT $3 OFFSET $4
      `,
      [userId, cutoff, normalizedPageSize, offset]
    );

    return {
      items: rows.rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        type: row.type,
        request: parseJson<Record<string, unknown>>(row.request_json, {}),
        response: parseJson<Record<string, unknown>>(row.response_json, {}),
        createdAt: toIsoString(row.created_at)
      })),
      page: normalizedPage,
      pageSize: normalizedPageSize,
      total: Number(totalRow.rows[0]?.count ?? 0)
    };
  }

  private async initialize(databaseFile?: string) {
    if (this.adminPool && databaseFile) {
      const schema = schemaNameFromFile(databaseFile);
      try {
        await this.adminPool.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "23505" && code !== "42P06") {
          throw error;
        }
      }
    }

    const client = await this.pool.connect();
    try {
      await ensurePostgresSchema(client);
      await this.seedAppSettingsIfNeeded(client);
      await this.seedInitialData(client);
      await this.seedUsersIfNeeded(client);
    } finally {
      client.release();
    }
  }

  private async seedInitialData(client: PoolClient) {
    const countResult = await client.query<{ count: string }>("SELECT COUNT(*)::text as count FROM monitors");
    const monitorCount = Number(countResult.rows[0]?.count ?? 0);
    if (monitorCount > 0) {
      return;
    }

    for (const monitor of seedMonitors) {
      await client.query(
        `
          INSERT INTO monitors (
            id,
            type,
            name,
            normalized_name,
            group_name,
            url,
            host,
            port,
            method,
            interval_seconds,
            timeout_ms,
            headers_json,
            body,
            expected_status_codes_json,
            response_assertions_json
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        `,
        [
          monitor.id,
          monitor.type,
          monitor.name,
          normalizeMonitorName(monitor.name),
          monitor.groupName,
          getMonitorAddress(monitor),
          monitor.type === "tcp" ? monitor.host : null,
          monitor.type === "tcp" ? monitor.port : null,
          monitor.type === "http" ? monitor.method : "GET",
          monitor.intervalSeconds,
          monitor.timeoutMs,
          stringifyNullableJson(monitor.type === "http" ? monitor.headers : undefined),
          monitor.type === "http" ? monitor.body ?? null : null,
          JSON.stringify(monitor.type === "http" ? monitor.expectedStatusCodes : []),
          stringifyNullableJson(monitor.type === "http" ? monitor.responseAssertions : undefined)
        ]
      );
    }

    for (const result of seedResults) {
      await client.query(
        `
          INSERT INTO probe_results (
            id,
            monitor_id,
            started_at,
            duration_ms,
            status,
            status_code,
            error_message,
            assertion_results_json
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          result.id,
          result.monitorId,
          result.startedAt,
          result.durationMs,
          result.status,
          result.statusCode ?? null,
          result.errorMessage ?? null,
          stringifyNullableJson(result.assertionResults)
        ]
      );
    }
  }

  private async seedUsersIfNeeded(client: PoolClient) {
    const countResult = await client.query<{ count: string }>("SELECT COUNT(*)::text as count FROM users");
    if (Number(countResult.rows[0]?.count ?? 0) > 0) {
      await this.upgradeLegacyPasswordsIfNeeded(client);
      return;
    }

    for (const user of seedUsers) {
      await client.query(
        "INSERT INTO users (id, username, normalized_username, password, role) VALUES ($1, $2, $3, $4, $5)",
        [user.id, user.username, user.username.toLowerCase(), hashPassword(user.password), user.role]
      );
    }
  }

  private async seedAppSettingsIfNeeded(client: PoolClient) {
    await client.query(
      `
        INSERT INTO app_settings (key, value)
        VALUES ($1, $2), ($3, $4), ($5, $6), ($7, $8)
        ON CONFLICT (key) DO NOTHING
      `,
      [
        MONITOR_PROBE_RETENTION_DAYS_SETTING,
        String(DEFAULT_MONITOR_PROBE_RETENTION_DAYS),
        BOARD_PROBE_RETENTION_DAYS_SETTING,
        String(DEFAULT_BOARD_PROBE_RETENTION_DAYS),
        API_CONSOLE_HISTORY_RETENTION_DAYS_SETTING,
        String(DEFAULT_API_CONSOLE_HISTORY_RETENTION_DAYS),
        MONITOR_WARNING_WINDOW_SIZE_SETTING,
        String(DEFAULT_MONITOR_WARNING_WINDOW_SIZE)
      ]
    );
  }

  private async upgradeLegacyPasswordsIfNeeded(client: PoolClient) {
    const result = await client.query<UserRow>("SELECT id, username, normalized_username, password, role FROM users");
    for (const user of result.rows) {
      if (!isPasswordHash(user.password)) {
        await client.query("UPDATE users SET password = $1 WHERE id = $2", [hashPassword(user.password), user.id]);
      }
    }
  }

  private async getNumericSetting(key: string, fallback: number) {
    const result = await this.pool.query<AppSettingRow>("SELECT key, value FROM app_settings WHERE key = $1", [key]);
    const parsed = Number(result.rows[0]?.value ?? fallback);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  private async getMonitorProbeRetentionCutoff() {
    const days = await this.getNumericSetting(
      MONITOR_PROBE_RETENTION_DAYS_SETTING,
      DEFAULT_MONITOR_PROBE_RETENTION_DAYS
    );
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  }

  private async getBoardProbeRetentionCutoff() {
    const days = await this.getNumericSetting(BOARD_PROBE_RETENTION_DAYS_SETTING, DEFAULT_BOARD_PROBE_RETENTION_DAYS);
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  }

  private async getApiConsoleHistoryRetentionCutoff() {
    const days = await this.getNumericSetting(
      API_CONSOLE_HISTORY_RETENTION_DAYS_SETTING,
      DEFAULT_API_CONSOLE_HISTORY_RETENTION_DAYS
    );
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  }

  private async getMonitorWarningWindowSize() {
    const count = await this.getNumericSetting(
      MONITOR_WARNING_WINDOW_SIZE_SETTING,
      DEFAULT_MONITOR_WARNING_WINDOW_SIZE
    );
    return Math.max(1, Math.floor(count));
  }

  private async pruneMonitorProbeResults() {
    const cutoff = await this.getMonitorProbeRetentionCutoff();
    await this.pool.query("DELETE FROM probe_results WHERE started_at < $1", [cutoff]);
  }

  private async pruneBoardProbeResults() {
    const cutoff = await this.getBoardProbeRetentionCutoff();
    await this.pool.query("DELETE FROM board_probe_results WHERE started_at < $1", [cutoff]);
  }

  private async pruneApiConsoleHistory() {
    const cutoff = await this.getApiConsoleHistoryRetentionCutoff();
    await this.pool.query("DELETE FROM api_console_history WHERE created_at < $1", [cutoff]);
  }

  private async createUniqueId(name: string) {
    const baseId = slugifyMonitorName(name);
    let candidateId = baseId;
    let suffix = 1;

    while ((await this.pool.query<{ id: string }>("SELECT id FROM monitors WHERE id = $1", [candidateId])).rows[0]) {
      suffix += 1;
      candidateId = `${baseId}-${suffix}`;
    }

    return candidateId;
  }

  private mapMonitorRow(row: MonitorRow): MonitorDefinition {
    if (row.type === "tcp") {
      return {
        id: row.id,
        type: "tcp",
        name: row.name,
        groupName: row.group_name,
        enabled: row.enabled,
        host: row.host ?? "",
        port: row.port ?? 0,
        intervalSeconds: row.interval_seconds,
        timeoutMs: row.timeout_ms
      };
    }

    return {
      id: row.id,
      type: "http",
      name: row.name,
      groupName: row.group_name,
      enabled: row.enabled,
      url: row.url,
      method: row.method,
      followRedirects: row.follow_redirects,
      latencyWarningThresholdMs: row.latency_warning_threshold_ms ?? undefined,
      intervalSeconds: row.interval_seconds,
      timeoutMs: row.timeout_ms,
      headers: parseOptionalJson<Record<string, string>>(row.headers_json),
      body: row.body ?? undefined,
      expectedStatusCodes: parseJson<number[]>(row.expected_status_codes_json, []),
      responseAssertions: parseOptionalJson<ResponseAssertion[]>(row.response_assertions_json)
    };
  }

  private mapBoardRow(row: BoardRow): BoardDefinition {
    return {
      id: row.id,
      name: row.name,
      displayOrder: row.display_order,
      createdAt: toIsoString(row.created_at)
    };
  }

  private async getLatestBoardProbeResults(boardItemIds: string[]) {
    const recentProbeResults = await this.getRecentBoardProbeResults(boardItemIds, 1);
    const latestProbeResults = new Map<string, BoardProbeResult | null>();

    boardItemIds.forEach((boardItemId) => {
      latestProbeResults.set(boardItemId, recentProbeResults.get(boardItemId)?.[0] ?? null);
    });

    return latestProbeResults;
  }

  private async getRecentBoardProbeResults(boardItemIds: string[], limit = 1) {
    const recentProbeResults = new Map<string, BoardProbeResult[]>();
    if (boardItemIds.length === 0) {
      return recentProbeResults;
    }

    const cutoff = await this.getBoardProbeRetentionCutoff();
    const rows = await this.pool.query<BoardProbeResultRow>(
      `
        SELECT
          id,
          board_item_id,
          started_at,
          duration_ms,
          status,
          status_code,
          error_message,
          assertion_results_json
        FROM board_probe_results
        WHERE board_item_id = ANY($1::text[]) AND started_at >= $2
        ORDER BY board_item_id ASC, started_at DESC, id DESC
      `,
      [boardItemIds, cutoff]
    );

    rows.rows.forEach((row) => {
      const result = this.mapBoardProbeResultRow(row);
      const existingResults = recentProbeResults.get(result.boardItemId) ?? [];
      if (existingResults.length < limit) {
        existingResults.push(result);
        recentProbeResults.set(result.boardItemId, existingResults);
      }
    });

    boardItemIds.forEach((boardItemId) => {
      if (!recentProbeResults.has(boardItemId)) {
        recentProbeResults.set(boardItemId, []);
      }
    });

    return recentProbeResults;
  }

  private async getAggregatedMonitorMetrics(monitors: MonitorDefinition[], warningWindowSize: number) {
    const metricsByMonitorId = new Map<string, MonitorMetrics>();
    if (monitors.length === 0) {
      return metricsByMonitorId;
    }

    const uniqueMonitorIds = Array.from(new Set(monitors.map((monitor) => monitor.id)));
    const latencyThresholdByMonitorId = new Map(
      monitors
        .filter((monitor): monitor is HttpMonitorDefinition => monitor.type === "http")
        .map((monitor) => [monitor.id, monitor.latencyWarningThresholdMs] as const)
    );
    uniqueMonitorIds.forEach((monitorId) => {
      metricsByMonitorId.set(monitorId, emptyMonitorMetrics());
    });

    const cutoff = await this.getMonitorProbeRetentionCutoff();
    const rows = await this.pool.query<MonitorAggregateRow>(
      `
        WITH ranked_results AS (
          SELECT
            monitor_id,
            started_at,
            id,
            duration_ms,
            status,
            ROW_NUMBER() OVER (
              PARTITION BY monitor_id
              ORDER BY started_at DESC, id DESC
            ) AS recent_rank
          FROM probe_results
          WHERE monitor_id = ANY($1::text[]) AND started_at >= $2
        ),
        aggregate_rows AS (
          SELECT
            monitor_id,
            COUNT(*)::text AS total_checks,
            COUNT(*) FILTER (WHERE status = 'success')::text AS success_count,
            ROUND(AVG(duration_ms)::numeric, 2) AS average_latency_ms,
            percentile_disc(0.50) WITHIN GROUP (ORDER BY duration_ms) AS p50_latency_ms,
            percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_latency_ms,
            percentile_disc(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99_latency_ms
          FROM ranked_results
          GROUP BY monitor_id
        ),
        latest_rows AS (
          SELECT DISTINCT ON (monitor_id)
            monitor_id,
            status AS latest_status,
            duration_ms AS latest_duration_ms
          FROM ranked_results
          ORDER BY monitor_id ASC, started_at DESC, id DESC
        ),
        recent_rows AS (
          SELECT
            monitor_id,
            BOOL_OR(status = 'failure') AS has_recent_failure
          FROM ranked_results
          WHERE recent_rank <= $3
          GROUP BY monitor_id
        )
        SELECT
          aggregate_rows.monitor_id,
          aggregate_rows.total_checks,
          aggregate_rows.success_count,
          aggregate_rows.average_latency_ms,
          aggregate_rows.p50_latency_ms,
          aggregate_rows.p95_latency_ms,
          aggregate_rows.p99_latency_ms,
          latest_rows.latest_status,
          latest_rows.latest_duration_ms,
          COALESCE(recent_rows.has_recent_failure, false) AS has_recent_failure
        FROM aggregate_rows
        INNER JOIN latest_rows ON latest_rows.monitor_id = aggregate_rows.monitor_id
        LEFT JOIN recent_rows ON recent_rows.monitor_id = aggregate_rows.monitor_id
      `,
      [uniqueMonitorIds, cutoff, Math.max(1, warningWindowSize)]
    );

    rows.rows.forEach((row) => {
      metricsByMonitorId.set(
        row.monitor_id,
        mapMonitorAggregateRow(row, latencyThresholdByMonitorId.get(row.monitor_id))
      );
    });

    return metricsByMonitorId;
  }

  private async getLatestProbeResultsForMonitors(monitorIds: string[]) {
    const latestResults = new Map<string, ProbeResult | null>();
    if (monitorIds.length === 0) {
      return latestResults;
    }

    const uniqueMonitorIds = Array.from(new Set(monitorIds));
    uniqueMonitorIds.forEach((monitorId) => {
      latestResults.set(monitorId, null);
    });

    const cutoff = await this.getMonitorProbeRetentionCutoff();
    const rows = await this.pool.query<ProbeResultRow>(
      `
        SELECT DISTINCT ON (monitor_id)
          id,
          monitor_id,
          started_at,
          duration_ms,
          status,
          status_code,
          error_message,
          assertion_results_json
        FROM probe_results
        WHERE monitor_id = ANY($1::text[]) AND started_at >= $2
        ORDER BY monitor_id ASC, started_at DESC, id DESC
      `,
      [uniqueMonitorIds, cutoff]
    );

    rows.rows.forEach((row) => {
      const result = this.mapProbeResultRow(row);
      latestResults.set(result.monitorId, result);
    });

    return latestResults;
  }

  private async getProbeResultsForMonitors(monitorIds: string[]) {
    const monitorResults = new Map<string, ProbeResult[]>();
    if (monitorIds.length === 0) {
      return monitorResults;
    }

    const uniqueMonitorIds = Array.from(new Set(monitorIds));
    uniqueMonitorIds.forEach((monitorId) => {
      monitorResults.set(monitorId, []);
    });

    const cutoff = await this.getMonitorProbeRetentionCutoff();
    const rows = await this.pool.query<ProbeResultRow>(
      `
        SELECT *
        FROM probe_results
        WHERE monitor_id = ANY($1::text[]) AND started_at >= $2
        ORDER BY monitor_id ASC, started_at ASC, id ASC
      `,
      [uniqueMonitorIds, cutoff]
    );

    rows.rows.forEach((row) => {
      const result = this.mapProbeResultRow(row);
      monitorResults.get(result.monitorId)?.push(result);
    });

    return monitorResults;
  }

  private async getMonitorSnapshots(monitorIds: string[]) {
    const monitorSnapshots = new Map<
      string,
      NonNullable<BoardItemDetail["monitorSnapshot"]> | null
    >();

    if (monitorIds.length === 0) {
      return monitorSnapshots;
    }

    const uniqueMonitorIds = Array.from(new Set(monitorIds));
    uniqueMonitorIds.forEach((monitorId) => {
      monitorSnapshots.set(monitorId, null);
    });

    const [monitorRows, warningWindowSize, monitorResults] = await Promise.all([
      this.pool.query<MonitorRow>("SELECT * FROM monitors WHERE id = ANY($1::text[])", [uniqueMonitorIds]),
      this.getMonitorWarningWindowSize(),
      this.getProbeResultsForMonitors(uniqueMonitorIds)
    ]);

    monitorRows.rows.forEach((row) => {
      const monitor = this.mapMonitorRow(row);
      const results = monitorResults.get(monitor.id) ?? [];

      monitorSnapshots.set(monitor.id, {
        id: monitor.id,
        type: monitor.type,
        name: monitor.name,
        groupName: monitor.groupName,
        enabled: monitor.enabled,
        address: getMonitorAddress(monitor),
        intervalSeconds: monitor.intervalSeconds,
        timeoutMs: monitor.timeoutMs,
        followRedirects: monitor.type === "http" ? monitor.followRedirects : undefined,
        metrics: applyMonitorEnabledState(
          monitor,
          aggregateMonitorMetrics(
            results,
            warningWindowSize,
            monitor.type === "http" ? monitor.latencyWarningThresholdMs : undefined
          )
        ),
        recentResults: [...results].sort((left, right) => right.startedAt.localeCompare(left.startedAt)).slice(0, 20)
      });
    });

    return monitorSnapshots;
  }

  private mapBoardItemRow(row: BoardItemRow): BoardItemDefinition | null {
    const source = parseBoardItemSource(row.source_json);
    if (!source) {
      return null;
    }

    return {
      id: row.id,
      boardId: row.board_id,
      source,
      createdAt: toIsoString(row.created_at)
    };
  }

  private async normalizeBoardItemSource(source: BoardItemSource): Promise<BoardItemSource | null> {
    if (source.type === "monitor") {
      const monitorExists = await this.pool.query<{ id: string }>("SELECT id FROM monitors WHERE id = $1", [
        source.monitorId.trim()
      ]);

      if (!monitorExists.rows[0]) {
        return null;
      }

      return {
        type: "monitor",
        monitorId: source.monitorId.trim()
      };
    }

    if (source.type === "http") {
      const name = source.name.trim();
      const groupName = source.groupName.trim();
      const url = source.url.trim();
      const intervalSeconds = Number(source.intervalSeconds);
      const timeoutMs = Number(source.timeoutMs);
      const expectedStatusCodes = source.expectedStatusCodes
        .map((code) => Number(code))
        .filter((code) => Number.isInteger(code) && code >= 100 && code <= 599);

      if (
        !name ||
        !groupName ||
        !url ||
        !Number.isInteger(intervalSeconds) ||
        !Number.isInteger(timeoutMs) ||
        intervalSeconds < MIN_MONITOR_INTERVAL_SECONDS ||
        timeoutMs < MIN_MONITOR_TIMEOUT_MS ||
        timeoutMs > MAX_MONITOR_TIMEOUT_MS
      ) {
        return null;
      }

      return {
        type: "http",
        name,
        groupName,
        url,
        method: source.method,
        followRedirects: source.followRedirects ?? false,
        intervalSeconds,
        timeoutMs,
        expectedStatusCodes: expectedStatusCodes.length > 0 ? expectedStatusCodes : [200],
        headers: source.headers,
        body: source.body
      };
    }

    if (source.type !== "tcp") {
      return null;
    }

    const name = source.name.trim();
    const groupName = source.groupName.trim();
    const host = source.host.trim();
    const port = Number(source.port);
    const intervalSeconds = Number(source.intervalSeconds);
    const timeoutMs = Number(source.timeoutMs);

    if (
      !name ||
      !groupName ||
      !host ||
      !Number.isInteger(port) ||
      !Number.isInteger(intervalSeconds) ||
      !Number.isInteger(timeoutMs) ||
      port < 1 ||
      port > 65535 ||
      intervalSeconds < MIN_MONITOR_INTERVAL_SECONDS ||
      timeoutMs < MIN_MONITOR_TIMEOUT_MS ||
      timeoutMs > MAX_MONITOR_TIMEOUT_MS
    ) {
      return null;
    }

    return {
      type: "tcp",
      name,
      groupName,
      host,
      port,
      intervalSeconds,
      timeoutMs
    };
  }

  private mapBoardProbeResultRow(row: BoardProbeResultRow): BoardProbeResult {
    return {
      id: row.id,
      boardItemId: row.board_item_id,
      startedAt: toIsoString(row.started_at),
      durationMs: row.duration_ms,
      status: row.status,
      statusCode: row.status_code ?? undefined,
      errorMessage: row.error_message ?? undefined,
      assertionResults: parseOptionalJson(row.assertion_results_json)
    };
  }

  private mapProbeResultRow(row: ProbeResultRow): ProbeResult {
    return {
      id: row.id,
      monitorId: row.monitor_id,
      startedAt: toIsoString(row.started_at),
      durationMs: row.duration_ms,
      status: row.status,
      statusCode: row.status_code ?? undefined,
      errorMessage: row.error_message ?? undefined,
      assertionResults: parseOptionalJson(row.assertion_results_json)
    };
  }

  private mapUserRow(row: UserRow): AuthUser {
    return {
      id: row.id,
      username: row.username,
      role: row.role
    };
  }

  private async getBoardRecord(id: string) {
    const row = await this.pool.query<BoardRow>("SELECT * FROM boards WHERE id = $1", [id]);
    return row.rows[0] ? this.mapBoardRow(row.rows[0]) : null;
  }

  private async listBoardItemsForBoard(boardId: string): Promise<BoardItemDefinition[]> {
    const result = await this.pool.query<BoardItemRow>(
      "SELECT * FROM board_items WHERE board_id = $1 ORDER BY created_at ASC, id ASC",
      [boardId]
    );
    return result.rows
      .map((row) => this.mapBoardItemRow(row))
      .filter((item): item is BoardItemDefinition => item !== null);
  }
}

export function schemaNameFromFile(databaseFile: string) {
  return `sqlite_${createHash("sha1").update(databaseFile).digest("hex").slice(0, 16)}`;
}

function defaultDatabaseUrl() {
  return process.env.API_MONITOR_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/apitest";
}

function parsePositiveInt(value: string | undefined, fallback?: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return Math.floor(parsed);
}

function toIsoString(value: string | Date) {
  return typeof value === "string" ? value : value.toISOString();
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function parseOptionalJson<T>(value: string | null): T | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

function stringifyNullableJson(value: unknown) {
  if (value === undefined || value === null) {
    return null;
  }

  return JSON.stringify(value);
}

function maxTimestamp(...values: Array<string | Date | null | undefined>) {
  const normalizedValues = values
    .map((value) => (value ? toIsoString(value) : null))
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => right.localeCompare(left));

  return normalizedValues[0] ?? null;
}

function parseBoardItemSource(sourceJson: string): BoardItemSource | null {
  const source = parseOptionalJson<BoardItemSource>(sourceJson);
  if (!source) {
    return null;
  }

  if (source.type === "monitor") {
    return {
      type: "monitor",
      monitorId: source.monitorId
    };
  }

  if (source.type === "http") {
    return {
      type: "http",
      name: source.name,
      groupName: source.groupName,
      url: source.url,
      method: source.method,
      followRedirects: source.followRedirects ?? false,
      intervalSeconds: source.intervalSeconds,
      timeoutMs: source.timeoutMs,
      expectedStatusCodes: source.expectedStatusCodes,
      headers: source.headers,
      body: source.body
    };
  }

  if (source.type === "tcp") {
    return {
      type: "tcp",
      name: source.name,
      groupName: source.groupName,
      host: source.host,
      port: source.port,
      intervalSeconds: source.intervalSeconds,
      timeoutMs: source.timeoutMs
    };
  }

  return null;
}

function normalizeMonitorName(name: string) {
  return name.trim().toLowerCase();
}

function slugifyMonitorName(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || randomUUID();
}

function createHttpMonitorDefinition(id: string, input: Omit<HttpMonitorDefinition, "id">): HttpMonitorDefinition {
  return {
    id,
    type: "http",
    name: input.name.trim(),
    groupName: input.groupName.trim(),
    enabled: input.enabled,
    url: input.url.trim(),
    method: input.method,
    followRedirects: input.followRedirects ?? false,
    latencyWarningThresholdMs: input.latencyWarningThresholdMs,
    intervalSeconds: input.intervalSeconds,
    timeoutMs: input.timeoutMs,
    expectedStatusCodes: [...input.expectedStatusCodes],
    headers: input.headers,
    body: input.body,
    responseAssertions: input.responseAssertions
  };
}

function createTcpMonitorDefinition(id: string, input: Omit<TcpMonitorDefinition, "id">): TcpMonitorDefinition {
  return {
    id,
    type: "tcp",
    name: input.name.trim(),
    groupName: input.groupName.trim(),
    enabled: input.enabled,
    host: input.host.trim(),
    port: input.port,
    intervalSeconds: input.intervalSeconds,
    timeoutMs: input.timeoutMs
  };
}

function getMonitorAddress(monitor: MonitorDefinition) {
  return monitor.type === "tcp" ? `${monitor.host}:${monitor.port}` : monitor.url;
}

function applyMonitorEnabledState(monitor: MonitorDefinition, metrics: MonitorMetrics): MonitorMetrics {
  if (monitor.enabled) {
    return metrics;
  }

  return {
    ...metrics,
    displayStatus: "disabled"
  };
}

function emptyMonitorMetrics(): MonitorMetrics {
  return {
    totalChecks: 0,
    successRate: 0,
    errorRate: 0,
    averageLatencyMs: 0,
    p50LatencyMs: 0,
    p95LatencyMs: 0,
    p99LatencyMs: 0,
    latestStatus: "unknown",
    displayStatus: "unknown"
  };
}

function mapMonitorAggregateRow(row: MonitorAggregateRow, latencyWarningThresholdMs?: number): MonitorMetrics {
  const totalChecks = Number(row.total_checks ?? 0);
  if (totalChecks <= 0) {
    return emptyMonitorMetrics();
  }

  const successCount = Number(row.success_count ?? 0);
  const latestStatus = row.latest_status ?? "unknown";
  const hasRecentFailure = Boolean(row.has_recent_failure);
  const latestDurationMs = Number(row.latest_duration_ms ?? 0);
  const breachedLatencyThreshold =
    latestStatus === "success" &&
    Boolean(latencyWarningThresholdMs) &&
    latestDurationMs >= Number(latencyWarningThresholdMs);
  const successRate = Number(((successCount / totalChecks) * 100).toFixed(2));
  const errorRate = Number((((totalChecks - successCount) / totalChecks) * 100).toFixed(2));

  return {
    totalChecks,
    successRate,
    errorRate,
    averageLatencyMs: Number(Number(row.average_latency_ms ?? 0).toFixed(2)),
    p50LatencyMs: Number(row.p50_latency_ms ?? 0),
    p95LatencyMs: Number(row.p95_latency_ms ?? 0),
    p99LatencyMs: Number(row.p99_latency_ms ?? 0),
    latestStatus,
    displayStatus:
      latestStatus === "failure"
        ? "failure"
        : latestStatus === "success" && (hasRecentFailure || breachedLatencyThreshold)
          ? "warning"
          : latestStatus === "success"
            ? "success"
            : "unknown"
  };
}

function statusRank(status: DashboardLiveBoardItem["status"]) {
  switch (status) {
    case "failure":
      return 0;
    case "warning":
      return 1;
    case "unknown":
      return 2;
    case "success":
      return 3;
    default:
      return 4;
  }
}

function compareDashboardLiveBoardItems(left: DashboardLiveBoardItem, right: DashboardLiveBoardItem) {
  if (left.rank !== right.rank) {
    return left.rank - right.rank;
  }

  const startedAtComparison = (right.startedAt ? Date.parse(right.startedAt) : 0) - (left.startedAt ? Date.parse(left.startedAt) : 0);
  if (startedAtComparison !== 0) {
    return startedAtComparison;
  }

  return (right.durationMs ?? 0) - (left.durationMs ?? 0);
}

function sortDashboardLiveBoards(boards: DashboardLiveBoard[]) {
  const hasManualOrder = boards.some((board) => board.displayOrder !== null);
  const nextBoards = [...boards];

  nextBoards.sort((left, right) => {
    if (hasManualOrder) {
      const leftOrder = left.displayOrder ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.displayOrder ?? Number.MAX_SAFE_INTEGER;
      return leftOrder - rightOrder || Date.parse(left.createdAt) - Date.parse(right.createdAt);
    }

    if (left.rank !== right.rank) {
      return left.rank - right.rank;
    }

    return Date.parse(right.createdAt) - Date.parse(left.createdAt);
  });

  return nextBoards;
}
