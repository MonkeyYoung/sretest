import { describe, expect, it, vi } from "vitest";
import { ProbeScheduler } from "../src/domain/probe-scheduler";
import type { BoardItemDefinition, MonitorDefinition, ProbeResult } from "../src/domain/types";
import type { MonitorStore } from "../src/domain/store";

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, resolve, reject };
}

function createMonitor(id: string): MonitorDefinition {
  return {
    id,
    type: "http",
    name: id,
    groupName: "test",
    enabled: true,
    url: `https://example.com/${id}`,
    method: "GET",
    intervalSeconds: 60,
    timeoutMs: 5000,
    expectedStatusCodes: [200]
  };
}

function createFakeStore(monitors: MonitorDefinition[], boardItems: BoardItemDefinition[] = []) {
  return {
    waitUntilReady: vi.fn().mockResolvedValue(undefined),
    listMonitorDefinitions: vi.fn().mockResolvedValue(monitors),
    listBoardItems: vi.fn().mockResolvedValue(boardItems),
    insertProbeResult: vi.fn().mockImplementation(async (result: ProbeResult) => result),
    insertBoardProbeResult: vi.fn().mockResolvedValue(undefined)
  } as unknown as MonitorStore;
}

describe("ProbeScheduler", () => {
  it("caps due monitor execution by configured concurrency", async () => {
    const monitors = [createMonitor("one"), createMonitor("two"), createMonitor("three")];
    const store = createFakeStore(monitors);
    const releases = monitors.map(() => createDeferred<void>());
    let active = 0;
    let maxActive = 0;
    let nextReleaseIndex = 0;

    const transport = vi.fn(async () => {
      const release = releases[nextReleaseIndex++];
      active += 1;
      maxActive = Math.max(maxActive, active);
      await release.promise;
      active -= 1;
      return {
        statusCode: 200,
        durationMs: 25
      };
    });

    const scheduler = new ProbeScheduler(store, transport, {
      tickMs: 1000,
      maxConcurrentMonitors: 1
    } as ConstructorParameters<typeof ProbeScheduler>[2]);

    const tickPromise = (scheduler as unknown as { runTick: () => Promise<void> }).runTick();

    await vi.waitFor(() => {
      expect(transport).toHaveBeenCalledTimes(1);
    });

    releases[0].resolve();
    await vi.waitFor(() => {
      expect(transport).toHaveBeenCalledTimes(2);
    });

    releases[1].resolve();
    await vi.waitFor(() => {
      expect(transport).toHaveBeenCalledTimes(3);
    });

    releases[2].resolve();
    await tickPromise;

    expect(maxActive).toBe(1);
  });
});
