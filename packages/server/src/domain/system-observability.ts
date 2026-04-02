import { randomUUID } from "node:crypto";

export type SystemRequestSourceType = "probe_monitor" | "probe_board_item" | "api_console";
export type SystemRequestStatus = "running" | "success" | "failure" | "timeout" | "blocked";
export type SystemCheckStatus = "healthy" | "warning" | "failure";

export type TrackedSystemRequest = {
  id: string;
  sourceType: SystemRequestSourceType;
  label: string;
  target: string;
  method?: string;
  redirectEnabled?: boolean;
  startedAt: string;
  finishedAt?: string;
  queueWaitMs: number;
  executionMs: number;
  persistMs: number;
  durationMs: number;
  status: SystemRequestStatus;
  statusCode?: number;
  errorMessage?: string;
};

export type UpcomingSystemRequest = {
  id: string;
  sourceType: Exclude<SystemRequestSourceType, "api_console">;
  label: string;
  target: string;
  nextRunAt: string;
  waitMs: number;
};

export type SystemSelfCheckItem = {
  key: string;
  label: string;
  status: SystemCheckStatus;
  latencyMs: number;
  details: string;
};

export type SystemSelfCheckResult = {
  status: SystemCheckStatus;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  checks: SystemSelfCheckItem[];
};

type StartTrackedRequestInput = {
  sourceType: SystemRequestSourceType;
  label: string;
  target: string;
  method?: string;
  redirectEnabled?: boolean;
  dueAtMs?: number;
};

type CompleteTrackedRequestInput = {
  status: Exclude<SystemRequestStatus, "running">;
  statusCode?: number;
  errorMessage?: string;
  executionMs?: number;
  persistMs?: number;
};

const RECENT_REQUEST_LIMIT = 200;

export class SystemObservability {
  private readonly inFlightRequests = new Map<string, TrackedSystemRequest>();

  private recentRequests: TrackedSystemRequest[] = [];

  private latestSelfCheck: SystemSelfCheckResult | null = null;

  startRequest(input: StartTrackedRequestInput) {
    const startedAt = new Date().toISOString();
    const record: TrackedSystemRequest = {
      id: randomUUID(),
      sourceType: input.sourceType,
      label: input.label,
      target: input.target,
      method: input.method,
      redirectEnabled: input.redirectEnabled,
      startedAt,
      queueWaitMs: input.dueAtMs ? Math.max(0, Date.now() - input.dueAtMs) : 0,
      executionMs: 0,
      persistMs: 0,
      durationMs: 0,
      status: "running"
    };

    this.inFlightRequests.set(record.id, record);

    return {
      id: record.id,
      complete: (result: CompleteTrackedRequestInput) => {
        const activeRecord = this.inFlightRequests.get(record.id);
        if (!activeRecord) {
          return;
        }

        const finishedAt = new Date().toISOString();
        const completedRecord: TrackedSystemRequest = {
          ...activeRecord,
          finishedAt,
          executionMs: result.executionMs ?? Math.max(0, Date.now() - new Date(activeRecord.startedAt).getTime()),
          persistMs: result.persistMs ?? 0,
          durationMs: Math.max(0, Date.now() - new Date(activeRecord.startedAt).getTime()),
          status: result.status,
          statusCode: result.statusCode,
          errorMessage: result.errorMessage
        };

        this.inFlightRequests.delete(record.id);
        this.recentRequests = [completedRecord, ...this.recentRequests].slice(0, RECENT_REQUEST_LIMIT);
      }
    };
  }

  listRequestSnapshot(upcoming: UpcomingSystemRequest[]) {
    return {
      inFlight: Array.from(this.inFlightRequests.values())
        .map((record) => ({
          ...record,
          executionMs: Math.max(0, Date.now() - new Date(record.startedAt).getTime()),
          durationMs: Math.max(0, Date.now() - new Date(record.startedAt).getTime())
        }))
        .sort((left, right) => right.startedAt.localeCompare(left.startedAt)),
      recent: [...this.recentRequests].sort((left, right) => right.startedAt.localeCompare(left.startedAt)),
      upcoming
    };
  }

  getDiagnostics() {
    const statusCounts = this.recentRequests.reduce<Record<string, number>>(
      (counts, request) => ({
        ...counts,
        [request.status]: (counts[request.status] ?? 0) + 1
      }),
      {
        success: 0,
        failure: 0,
        timeout: 0,
        blocked: 0
      }
    );

    const failureReasonMap = new Map<string, number>();
    this.recentRequests.forEach((request) => {
      if (!request.errorMessage || request.status === "success") {
        return;
      }

      failureReasonMap.set(request.errorMessage, (failureReasonMap.get(request.errorMessage) ?? 0) + 1);
    });

    return {
      statusCounts,
      stageAverages: {
        queueWaitMs: averageRounded(this.recentRequests.map((request) => request.queueWaitMs)),
        executionMs: averageRounded(this.recentRequests.map((request) => request.executionMs)),
        persistMs: averageRounded(this.recentRequests.map((request) => request.persistMs)),
        totalMs: averageRounded(this.recentRequests.map((request) => request.durationMs))
      },
      stageMaxima: {
        queueWaitMs: maxStageEntry(this.recentRequests, "queueWaitMs"),
        executionMs: maxStageEntry(this.recentRequests, "executionMs"),
        persistMs: maxStageEntry(this.recentRequests, "persistMs"),
        totalMs: maxStageEntry(this.recentRequests, "durationMs")
      },
      failureReasons: Array.from(failureReasonMap.entries())
        .map(([reason, count]) => ({ reason, count }))
        .sort((left, right) => right.count - left.count || left.reason.localeCompare(right.reason))
        .slice(0, 5),
      slowRequests: [...this.recentRequests]
        .sort((left, right) => right.durationMs - left.durationMs || right.startedAt.localeCompare(left.startedAt))
        .slice(0, 5)
    };
  }

  setLatestSelfCheck(result: SystemSelfCheckResult) {
    this.latestSelfCheck = result;
  }

  getLatestSelfCheck() {
    return this.latestSelfCheck;
  }
}

function averageRounded(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function maxStageEntry(requests: TrackedSystemRequest[], key: "queueWaitMs" | "executionMs" | "persistMs" | "durationMs") {
  const winner = [...requests].sort((left, right) => right[key] - left[key] || right.startedAt.localeCompare(left.startedAt))[0];
  if (!winner) {
    return null;
  }

  return {
    label: winner.label,
    value: winner[key]
  };
}
