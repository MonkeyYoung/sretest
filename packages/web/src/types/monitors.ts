export type MonitorSummary = {
  id: string;
  name: string;
  type: "http" | "tcp";
  groupName: string;
  enabled: boolean;
  address: string;
  latestStatus: "success" | "failure" | "unknown";
  displayStatus?: "success" | "failure" | "warning" | "unknown" | "disabled";
  successRate: number;
  errorRate?: number;
  averageLatencyMs: number;
  p50LatencyMs?: number;
  p95LatencyMs: number;
  p99LatencyMs?: number;
  totalChecks: number;
  intervalSeconds?: number;
  timeoutMs?: number;
  method?: string;
  url?: string;
  host?: string;
  port?: number;
  followRedirects?: boolean;
  latencyWarningThresholdMs?: number;
};

export type DashboardData = {
  summary: {
    totalMonitors: number;
    degradedMonitors: number;
    averageSuccessRate: number;
    averageP95LatencyMs: number;
  };
  monitors: MonitorSummary[];
  liveBoards: DashboardLiveBoard[];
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
  status: "success" | "failure" | "warning" | "unknown" | "disabled";
  rank: number;
};

export type DashboardLiveBoard = {
  id: string;
  name: string;
  createdAt: string;
  displayOrder: number | null;
  rotationAnchorAt: string;
  totalItems: number;
  healthyItems: number;
  rank: number;
  items: DashboardLiveBoardItem[];
};

export type MonitorDetail = {
  id: string;
  name: string;
  type: "http" | "tcp";
  groupName: string;
  enabled: boolean;
  address: string;
  url?: string;
  host?: string;
  port?: number;
  method?: string;
  followRedirects?: boolean;
  latencyWarningThresholdMs?: number;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatusCodes?: number[];
  headers?: Record<string, string>;
  body?: string;
  metrics: {
    totalChecks: number;
    successRate: number;
    errorRate: number;
    averageLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    p99LatencyMs: number;
    latestStatus: "success" | "failure" | "unknown";
    displayStatus?: "success" | "failure" | "warning" | "unknown" | "disabled";
  };
  recentResults: Array<{
    id: string;
    startedAt: string;
    durationMs: number;
    status: "success" | "failure";
    statusCode?: number;
    errorMessage?: string;
  }>;
  recentResultsPage: {
    page: number;
    pageSize: number;
    total: number;
  };
  recentResultsSort?: {
    field: "startedAt" | "durationMs";
    direction: "asc" | "desc";
  };
};

export type HttpMonitorCreateInput = {
  type: "http";
  name: string;
  groupName: string;
  enabled?: boolean;
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  followRedirects?: boolean;
  latencyWarningThresholdMs?: number;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatusCodes: number[];
  headers?: Record<string, string>;
  body?: string;
};

export type TcpMonitorCreateInput = {
  type: "tcp";
  name: string;
  groupName: string;
  enabled?: boolean;
  host: string;
  port: number;
  intervalSeconds: number;
  timeoutMs: number;
};

export type MonitorCreateInput = HttpMonitorCreateInput | TcpMonitorCreateInput;
export type MonitorUpdateInput = MonitorCreateInput;
