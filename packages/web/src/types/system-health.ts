export type SystemHealthSummary = {
  apiStatus: string;
  databaseStatus: string;
  schedulerStatus: string;
  monitorCount: number;
  boardCount: number;
  queuedRequestCount: number;
  inFlightRequestCount: number;
  overdueRequestCount: number;
  lastSchedulerRunAt: string | null;
  lastSuccessfulProbeAt: string | null;
  schedulerDriftMs: number;
};

export type SystemRequestEntry = {
  id: string;
  sourceType: string;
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
  status: string;
  statusCode?: number;
  errorMessage?: string;
};

export type UpcomingSystemRequestEntry = {
  id: string;
  sourceType: string;
  label: string;
  target: string;
  nextRunAt: string;
  waitMs: number;
};

export type FailureReasonEntry = {
  reason: string;
  count: number;
};

export type SystemSelfCheckItem = {
  key: string;
  label: string;
  status: string;
  latencyMs: number;
  details: string;
};

export type SystemSelfCheckResult = {
  status: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  checks: SystemSelfCheckItem[];
};

export type SystemHealthResponse = {
  summary: SystemHealthSummary;
  diagnostics: {
    statusCounts: Record<string, number>;
    stageAverages: {
      queueWaitMs: number;
      executionMs: number;
      persistMs: number;
      totalMs: number;
    };
    stageMaxima: {
      queueWaitMs: { label: string; value: number } | null;
      executionMs: { label: string; value: number } | null;
      persistMs: { label: string; value: number } | null;
      totalMs: { label: string; value: number } | null;
    };
    failureReasons: FailureReasonEntry[];
    slowRequests: SystemRequestEntry[];
  };
  latestSelfCheck: SystemSelfCheckResult | null;
  requests: SystemRequestsResponse;
};

export type SystemRequestsResponse = {
  inFlight: SystemRequestEntry[];
  recent: SystemRequestEntry[];
  upcoming: UpcomingSystemRequestEntry[];
};
