import { describe, expect, it, vi } from "vitest";
import { SystemObservability } from "../src/domain/system-observability";

describe("SystemObservability", () => {
  it("tracks queue wait, execution, persist, and total durations for completed requests", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-24T10:00:00.000Z"));

    const observability = new SystemObservability();
    const handle = observability.startRequest({
      sourceType: "probe_monitor",
      label: "Catalog Health",
      target: "https://example.com/catalog/health",
      dueAtMs: Date.now() - 1500
    });

    vi.setSystemTime(new Date("2026-03-24T10:00:02.500Z"));
    handle.complete({
      status: "success",
      statusCode: 200,
      executionMs: 2100,
      persistMs: 180
    });

    const snapshot = observability.listRequestSnapshot([]);

    expect(snapshot.recent[0]).toEqual(
      expect.objectContaining({
        queueWaitMs: 1500,
        executionMs: 2100,
        persistMs: 180,
        durationMs: 2500
      })
    );
  });

  it("aggregates stage diagnostics from recent requests", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-24T10:00:00.000Z"));

    const observability = new SystemObservability();
    const first = observability.startRequest({
      sourceType: "probe_monitor",
      label: "A",
      target: "https://example.com/a",
      dueAtMs: Date.now() - 1000
    });
    const second = observability.startRequest({
      sourceType: "api_console",
      label: "B",
      target: "https://example.com/b"
    });

    vi.setSystemTime(new Date("2026-03-24T10:00:01.000Z"));
    first.complete({ status: "timeout", errorMessage: "Request timed out", executionMs: 900, persistMs: 50 });
    second.complete({ status: "success", statusCode: 200, executionMs: 400, persistMs: 25 });

    const diagnostics = observability.getDiagnostics();

    expect(diagnostics.stageAverages).toEqual({
      queueWaitMs: 500,
      executionMs: 650,
      persistMs: 38,
      totalMs: 1000
    });
    expect(diagnostics.stageMaxima).toEqual(
      expect.objectContaining({
        queueWaitMs: expect.objectContaining({ label: "A", value: 1000 }),
        executionMs: expect.objectContaining({ label: "A", value: 900 }),
        persistMs: expect.objectContaining({ label: "A", value: 50 })
      })
    );
  });
});
