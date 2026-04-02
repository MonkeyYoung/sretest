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
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      intervalSeconds: number;
      timeoutMs: number;
      followRedirects?: boolean;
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
  assertionResults?: Array<{
    path: string;
    expected: string | number | boolean;
    actual: unknown;
    passed: boolean;
  }>;
};

export type BoardDetail = BoardDefinition & {
  items: Array<
    BoardItemDefinition & {
      monitorSnapshot?: {
        id: string;
        type: "http" | "tcp";
        name: string;
        groupName: string;
        enabled: boolean;
        address: string;
        intervalSeconds: number;
        timeoutMs: number;
        followRedirects?: boolean;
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
          monitorId: string;
          startedAt: string;
          durationMs: number;
          status: "success" | "failure";
          statusCode?: number;
          errorMessage?: string;
        }>;
      } | null;
      latestMonitorMetrics?: {
        totalChecks: number;
        successRate: number;
        errorRate: number;
        averageLatencyMs: number;
        p50LatencyMs: number;
        p95LatencyMs: number;
        p99LatencyMs: number;
        latestStatus: "success" | "failure" | "unknown";
        displayStatus?: "success" | "failure" | "warning" | "unknown" | "disabled";
      } | null;
      latestProbeResult: BoardProbeResult | null;
      probeMetrics?: {
        totalChecks: number;
        successRate: number;
        errorRate: number;
        averageLatencyMs: number;
        p50LatencyMs: number;
        p95LatencyMs: number;
        p99LatencyMs: number;
        latestStatus: "success" | "failure" | "unknown";
        displayStatus?: "success" | "failure" | "warning" | "unknown" | "disabled";
      } | null;
      latestMonitorResult?: {
        id: string;
        monitorId: string;
        startedAt: string;
        durationMs: number;
        status: "success" | "failure";
        statusCode?: number;
        errorMessage?: string;
      } | null;
      recentProbeResults?: BoardProbeResult[];
    }
  >;
};

export type BoardItemDetail = BoardDetail["items"][number];

export type CreateBoardInput = Pick<BoardDefinition, "name">;

export type AddBoardItemInput = {
  source: BoardItemSource;
};
