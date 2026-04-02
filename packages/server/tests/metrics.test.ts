import { describe, expect, it } from "vitest";
import { aggregateMonitorMetrics } from "../src/domain/metrics";
import type { ProbeResult } from "../src/domain/types";

const sampleResults: ProbeResult[] = [
  {
    id: "r-1",
    monitorId: "catalog",
    startedAt: "2026-03-18T10:00:00.000Z",
    durationMs: 120,
    status: "success",
    statusCode: 200
  },
  {
    id: "r-2",
    monitorId: "catalog",
    startedAt: "2026-03-18T10:01:00.000Z",
    durationMs: 250,
    status: "success",
    statusCode: 200
  },
  {
    id: "r-3",
    monitorId: "catalog",
    startedAt: "2026-03-18T10:02:00.000Z",
    durationMs: 800,
    status: "failure",
    statusCode: 503,
    errorMessage: "upstream unavailable"
  },
  {
    id: "r-4",
    monitorId: "catalog",
    startedAt: "2026-03-18T10:03:00.000Z",
    durationMs: 400,
    status: "success",
    statusCode: 200
  }
];

describe("aggregateMonitorMetrics", () => {
  it("computes availability and latency metrics for a monitor", () => {
    const summary = aggregateMonitorMetrics(sampleResults);

    expect(summary.totalChecks).toBe(4);
    expect(summary.successRate).toBe(75);
    expect(summary.errorRate).toBe(25);
    expect(summary.averageLatencyMs).toBe(392.5);
    expect(summary.p50LatencyMs).toBe(250);
    expect(summary.p95LatencyMs).toBe(400);
    expect(summary.p99LatencyMs).toBe(400);
    expect(summary.latestStatus).toBe("success");
  });

  it("marks the monitor warning when the latest successful response breaches the latency threshold", () => {
    const summary = aggregateMonitorMetrics(
      [
        {
          id: "r-1",
          monitorId: "catalog",
          startedAt: "2026-03-18T10:00:00.000Z",
          durationMs: 120,
          status: "success",
          statusCode: 200
        },
        {
          id: "r-2",
          monitorId: "catalog",
          startedAt: "2026-03-18T10:01:00.000Z",
          durationMs: 850,
          status: "success",
          statusCode: 200
        }
      ],
      5,
      500
    );

    expect(summary.latestStatus).toBe("success");
    expect(summary.displayStatus).toBe("warning");
  });
});
