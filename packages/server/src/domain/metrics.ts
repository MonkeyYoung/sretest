import type { MonitorMetrics, ProbeResult } from "./types.js";

const percentileFromSorted = (sortedValues: number[], percentile: number) => {
  if (sortedValues.length === 0) {
    return 0;
  }

  const index = Math.floor((percentile / 100) * (sortedValues.length - 1));
  return sortedValues[Math.max(index, 0)];
};

export const aggregateMonitorMetrics = (
  results: ProbeResult[],
  warningWindowSize = 5,
  latencyWarningThresholdMs?: number
): MonitorMetrics => {
  if (results.length === 0) {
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

  const sortedByTime = [...results].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const latestResult = sortedByTime.at(-1) ?? null;
  const latestStatus = latestResult?.status ?? "unknown";
  const recentWindow = sortedByTime.slice(-Math.max(1, warningWindowSize));
  const hasFailureInRecentWindow = recentWindow.some((item) => item.status === "failure");
  const breachedLatencyThreshold =
    latestResult?.status === "success" &&
    typeof latencyWarningThresholdMs === "number" &&
    latencyWarningThresholdMs > 0 &&
    latestResult.durationMs >= latencyWarningThresholdMs;
  const latencyValues = [...results].map((item) => item.durationMs).sort((a, b) => a - b);
  const successCount = results.filter((item) => item.status === "success").length;
  const averageLatencyMs =
    results.reduce((sum, item) => sum + item.durationMs, 0) / results.length;

  return {
    totalChecks: results.length,
    successRate: Number(((successCount / results.length) * 100).toFixed(2)),
    errorRate: Number((((results.length - successCount) / results.length) * 100).toFixed(2)),
    averageLatencyMs: Number(averageLatencyMs.toFixed(2)),
    p50LatencyMs: percentileFromSorted(latencyValues, 50),
    p95LatencyMs: percentileFromSorted(latencyValues, 95),
    p99LatencyMs: percentileFromSorted(latencyValues, 99),
    latestStatus,
    displayStatus:
      latestStatus === "failure"
        ? "failure"
        : latestStatus === "success" && (hasFailureInRecentWindow || breachedLatencyThreshold)
          ? "warning"
          : latestStatus === "success"
            ? "success"
            : "unknown"
  };
};
