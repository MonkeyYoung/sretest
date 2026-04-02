export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type MonitorType = "http" | "tcp";
export type UserRole = "admin" | "viewer";

export type AuthUser = {
  id: string;
  username: string;
  role: UserRole;
};

export type AuditLogEntry = {
  id: string;
  userId?: string;
  username?: string;
  action: string;
  target?: string;
  outcome: "success" | "failure" | "blocked";
  ipAddress?: string;
  details?: Record<string, unknown>;
  createdAt: string;
};

export type ApiConsoleHistoryEntry = {
  id: string;
  userId: string;
  type: "http" | "tcp";
  request: Record<string, unknown>;
  response: Record<string, unknown>;
  createdAt: string;
};

export type PaginatedProbeResults = {
  items: ProbeResult[];
  page: number;
  pageSize: number;
  total: number;
};

export type PaginatedApiConsoleHistory = {
  items: ApiConsoleHistoryEntry[];
  page: number;
  pageSize: number;
  total: number;
};

export type ResponseAssertion = {
  type: "json_path_equals";
  path: string;
  expected: string | number | boolean;
};

export type AssertionResult = {
  path: string;
  expected: string | number | boolean;
  actual: unknown;
  passed: boolean;
};

type MonitorBase = {
  id: string;
  name: string;
  groupName: string;
  enabled: boolean;
  intervalSeconds: number;
  timeoutMs: number;
};

export type HttpMonitorDefinition = MonitorBase & {
  type: "http";
  url: string;
  method: HttpMethod;
  followRedirects?: boolean;
  latencyWarningThresholdMs?: number;
  headers?: Record<string, string>;
  body?: string;
  expectedStatusCodes: number[];
  responseAssertions?: ResponseAssertion[];
};

export type TcpMonitorDefinition = MonitorBase & {
  type: "tcp";
  host: string;
  port: number;
};

export type MonitorDefinition = HttpMonitorDefinition | TcpMonitorDefinition;

export type ProbeResult = {
  id: string;
  monitorId: string;
  startedAt: string;
  durationMs: number;
  status: "success" | "failure";
  statusCode?: number;
  errorMessage?: string;
  assertionResults?: AssertionResult[];
};

export type MonitorDisplayStatus = "success" | "failure" | "warning" | "unknown" | "disabled";

export type BoardDefinition = {
  id: string;
  name: string;
  createdAt: string;
  displayOrder: number | null;
};

export type BoardSummary = BoardDefinition & {
  totalItems: number;
  healthyItems: number;
};

export type DashboardLiveBoardItem = {
  id: string;
  title: string;
  sourceKind: "monitor" | "http" | "tcp";
  groupName: string | null;
  addressLine: string | null;
  createdAt: string;
  durationMs: number | null;
  errorMessage: string | null;
  intervalSeconds: number;
  startedAt: string | null;
  status: MonitorDisplayStatus;
  rank: number;
};

export type DashboardLiveBoard = BoardDefinition & {
  rotationAnchorAt: string;
  totalItems: number;
  healthyItems: number;
  rank: number;
  items: DashboardLiveBoardItem[];
};

export type BoardItemSource =
  | {
      type: "monitor";
      monitorId: string;
    }
  | {
      type: "http";
      name: string;
      groupName: string;
      url: string;
      method: HttpMethod;
      followRedirects?: boolean;
      intervalSeconds: number;
      timeoutMs: number;
      expectedStatusCodes: number[];
      headers?: Record<string, string>;
      body?: string;
    }
  | {
      type: "tcp";
      name: string;
      groupName: string;
      host: string;
      port: number;
      intervalSeconds: number;
      timeoutMs: number;
    };

export type BoardItemDefinition = {
  id: string;
  boardId: string;
  source: BoardItemSource;
  createdAt: string;
};

export type BoardProbeResult = {
  id: string;
  boardItemId: string;
  startedAt: string;
  durationMs: number;
  status: "success" | "failure";
  statusCode?: number;
  errorMessage?: string;
  assertionResults?: AssertionResult[];
};

export type BoardItemDetail = BoardItemDefinition & {
  monitorSnapshot?: {
    id: string;
    type: MonitorType;
    name: string;
    groupName: string;
    enabled: boolean;
    address: string;
    intervalSeconds: number;
    timeoutMs: number;
    followRedirects?: boolean;
    latencyWarningThresholdMs?: number;
    metrics: MonitorMetrics;
    recentResults: ProbeResult[];
  } | null;
  latestMonitorMetrics: MonitorMetrics | null;
  latestMonitorResult: ProbeResult | null;
  latestProbeResult: BoardProbeResult | null;
  probeMetrics?: MonitorMetrics | null;
  recentProbeResults?: BoardProbeResult[];
};

export type BoardDetail = BoardDefinition & {
  items: BoardItemDetail[];
};

export type MonitorMetrics = {
  totalChecks: number;
  successRate: number;
  errorRate: number;
  averageLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  latestStatus: "success" | "failure" | "unknown";
  displayStatus: MonitorDisplayStatus;
};
