import { runProbe } from "./probe-runner.js";
import { MonitorStore } from "./store.js";
import type { BoardItemDefinition, MonitorDefinition } from "./types.js";
import type { SystemObservability, UpcomingSystemRequest } from "./system-observability.js";
import {
  assertAllowedHttpTarget,
  assertAllowedTcpTarget,
  DisallowedNetworkTargetError
} from "../security/network-policy.js";

export type ProbeTransport = (monitor: MonitorDefinition) => Promise<{
  statusCode?: number;
  durationMs: number;
  body?: unknown;
}>;

type ProbeSchedulerOptions = {
  tickMs?: number;
  observability?: SystemObservability;
  maxConcurrentMonitors?: number;
  maxConcurrentBoardItems?: number;
};

export class ProbeScheduler {
  private readonly tickMs: number;

  private readonly observability?: SystemObservability;

  private readonly maxConcurrentMonitors: number;

  private readonly maxConcurrentBoardItems: number;

  private readonly nextRunAt = new Map<string, number>();

  private readonly inFlight = new Set<string>();

  private readonly blockedMonitors = new Set<string>();

  private readonly boardNextRunAt = new Map<string, number>();

  private readonly boardInFlight = new Set<string>();

  private readonly blockedBoardItems = new Set<string>();

  private timer: NodeJS.Timeout | null = null;

  private lastTickStartedAt: string | null = null;

  private lastTickCompletedAt: string | null = null;

  private lastTickDurationMs = 0;

  private lastTickError: string | null = null;

  constructor(
    private readonly store: MonitorStore,
    private readonly transport: ProbeTransport,
    options: ProbeSchedulerOptions = {}
  ) {
    this.tickMs = options.tickMs ?? 1000;
    this.observability = options.observability;
    this.maxConcurrentMonitors = Math.max(1, Math.floor(options.maxConcurrentMonitors ?? 4));
    this.maxConcurrentBoardItems = Math.max(1, Math.floor(options.maxConcurrentBoardItems ?? 4));
  }

  start() {
    if (this.timer) {
      return;
    }

    void this.primeRunState();

    this.timer = setInterval(() => {
      void this.runTick();
    }, this.tickMs);
  }

  stop() {
    if (!this.timer) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
  }

  registerMonitor(monitor: MonitorDefinition, runImmediately = true) {
    if (!monitor.enabled) {
      this.unregisterMonitor(monitor.id);
      return;
    }

    this.blockedMonitors.delete(monitor.id);
    this.nextRunAt.set(monitor.id, runImmediately ? Date.now() : Date.now() + monitor.intervalSeconds * 1000);
  }

  registerBoardItem(boardItem: BoardItemDefinition, runImmediately = true) {
    if (boardItem.source.type === "monitor") {
      return;
    }

    this.blockedBoardItems.delete(boardItem.id);
    this.boardNextRunAt.set(
      boardItem.id,
      runImmediately ? Date.now() : Date.now() + boardItem.source.intervalSeconds * 1000
    );
  }

  unregisterMonitor(monitorId: string) {
    this.nextRunAt.delete(monitorId);
    this.inFlight.delete(monitorId);
  }

  unregisterBoardItem(boardItemId: string) {
    this.boardNextRunAt.delete(boardItemId);
    this.boardInFlight.delete(boardItemId);
  }

  async runNow(monitor: MonitorDefinition) {
    if (!monitor.enabled) {
      this.unregisterMonitor(monitor.id);
      return;
    }

    await this.executeMonitor(monitor);
  }

  async runNowBoardItem(boardItem: BoardItemDefinition) {
    if (boardItem.source.type === "monitor") {
      return;
    }

    await this.executeBoardItem(boardItem);
  }

  async getSystemSnapshot(windowMs = 60_000) {
    await this.store.waitUntilReady();
    const now = Date.now();
    const [monitors, boardItems] = await Promise.all([
      this.store.listMonitorDefinitions(),
      this.store.listBoardItems()
    ]);

    const monitorEntries = monitors.filter((monitor) => monitor.enabled).map((monitor) => ({
      id: monitor.id,
      sourceType: "probe_monitor" as const,
      label: monitor.name,
      target: monitor.type === "http" ? monitor.url : `${monitor.host}:${monitor.port}`,
      nextRunAt: this.nextRunAt.get(monitor.id) ?? now,
      running: this.inFlight.has(monitor.id)
    }));
    const boardEntries = boardItems
      .filter(
        (
          item
        ): item is BoardItemDefinition & {
          source: Exclude<BoardItemDefinition["source"], { type: "monitor" }>;
        } => item.source.type !== "monitor"
      )
      .map((item) => ({
        id: item.id,
        sourceType: "probe_board_item" as const,
        label: item.source.name,
        target: item.source.type === "http" ? item.source.url : `${item.source.host}:${item.source.port}`,
        nextRunAt: this.boardNextRunAt.get(item.id) ?? now,
        running: this.boardInFlight.has(item.id)
      }));

    const entries = [...monitorEntries, ...boardEntries];
    const queuedCount = entries.filter((entry) => !entry.running && entry.nextRunAt <= now).length;
    const overdueCount = entries.filter((entry) => !entry.running && entry.nextRunAt < now - this.tickMs).length;
    const upcoming: UpcomingSystemRequest[] = entries
      .filter((entry) => !entry.running && entry.nextRunAt > now && entry.nextRunAt <= now + windowMs)
      .sort((left, right) => left.nextRunAt - right.nextRunAt || left.label.localeCompare(right.label))
      .slice(0, 20)
      .map((entry) => ({
        id: entry.id,
        sourceType: entry.sourceType,
        label: entry.label,
        target: entry.target,
        nextRunAt: new Date(entry.nextRunAt).toISOString(),
        waitMs: Math.max(0, entry.nextRunAt - now)
      }));

    return {
      status: this.timer ? "running" : "stopped",
      tickMs: this.tickMs,
      queuedCount,
      inFlightCount: this.inFlight.size + this.boardInFlight.size,
      overdueCount,
      lastTickStartedAt: this.lastTickStartedAt,
      lastTickCompletedAt: this.lastTickCompletedAt,
      lastTickDurationMs: this.lastTickDurationMs,
      lastTickError: this.lastTickError,
      upcoming
    };
  }

  private async runTick() {
    const startedAtMs = Date.now();
    this.lastTickStartedAt = new Date(startedAtMs).toISOString();
    this.lastTickError = null;

    try {
      await this.runDueWork();
    } catch (error) {
      this.lastTickError = error instanceof Error ? error.message : "Unknown scheduler error";
    } finally {
      this.lastTickCompletedAt = new Date().toISOString();
      this.lastTickDurationMs = Date.now() - startedAtMs;
    }
  }

  private async runDueWork() {
    await Promise.all([this.runDueMonitors(), this.runDueBoardItems()]);
  }

  private async primeRunState() {
    await this.store.waitUntilReady();
    const now = Date.now();
    const monitors = await this.store.listMonitorDefinitions();
    monitors.forEach((monitor) => {
      if (monitor.enabled) {
        this.nextRunAt.set(monitor.id, now);
      }
    });

    const boardItems = await this.store.listBoardItems();
    boardItems.forEach((boardItem) => {
      if ((boardItem.source.type === "tcp" || boardItem.source.type === "http") && !this.blockedBoardItems.has(boardItem.id)) {
        this.boardNextRunAt.set(boardItem.id, now);
      }
    });
  }

  private async runDueMonitors() {
    await this.store.waitUntilReady();
    const now = Date.now();
    const monitors = await this.store.listMonitorDefinitions();
    const dueMonitors = monitors.filter((monitor) => {
      if (!monitor.enabled) {
        this.unregisterMonitor(monitor.id);
        return false;
      }

      if (this.blockedMonitors.has(monitor.id)) {
        return false;
      }

      const dueAt = this.nextRunAt.get(monitor.id) ?? now;
      return dueAt <= now && !this.inFlight.has(monitor.id);
    });

    await this.runWithConcurrencyLimit(dueMonitors, this.maxConcurrentMonitors, (monitor) => this.executeMonitor(monitor));
  }

  private async runDueBoardItems() {
    await this.store.waitUntilReady();
    const now = Date.now();
    const boardItems = await this.store.listBoardItems();
    const dueBoardItems = boardItems.filter((boardItem) => {
      if (boardItem.source.type === "monitor") {
        return false;
      }

      if (this.blockedBoardItems.has(boardItem.id)) {
        return false;
      }

      const dueAt = this.boardNextRunAt.get(boardItem.id) ?? now;
      return dueAt <= now && !this.boardInFlight.has(boardItem.id);
    });

    await this.runWithConcurrencyLimit(dueBoardItems, this.maxConcurrentBoardItems, (boardItem) =>
      this.executeBoardItem(boardItem)
    );
  }

  private async runWithConcurrencyLimit<T>(
    items: T[],
    concurrency: number,
    worker: (item: T) => Promise<void>
  ) {
    if (items.length === 0) {
      return;
    }

    for (let index = 0; index < items.length; index += concurrency) {
      await Promise.all(items.slice(index, index + concurrency).map((item) => worker(item)));
    }
  }

  private async executeMonitor(monitor: MonitorDefinition) {
    if (!monitor.enabled) {
      this.unregisterMonitor(monitor.id);
      return;
    }

    this.inFlight.add(monitor.id);
    const dueAtMs = this.nextRunAt.get(monitor.id) ?? Date.now();
    const trackedRequest = this.observability?.startRequest({
      sourceType: "probe_monitor",
      label: monitor.name,
      target: monitor.type === "http" ? monitor.url : `${monitor.host}:${monitor.port}`,
      method: monitor.type === "http" ? monitor.method : "TCP",
      redirectEnabled: monitor.type === "http" ? monitor.followRedirects : undefined,
      dueAtMs
    });

    try {
      const result = await runProbe(monitor, this.transport);
      const persistStartedAtMs = Date.now();
      await this.store.insertProbeResult(result);
      trackedRequest?.complete({
        status: result.status === "failure" && /timed out|timeout/i.test(result.errorMessage ?? "") ? "timeout" : result.status,
        statusCode: result.statusCode,
        errorMessage: result.errorMessage,
        executionMs: result.durationMs,
        persistMs: Date.now() - persistStartedAtMs
      });
    } catch (error) {
      if (error instanceof DisallowedNetworkTargetError) {
        trackedRequest?.complete({
          status: "blocked",
          errorMessage: error.message
        });
        this.blockedMonitors.add(monitor.id);
        this.unregisterMonitor(monitor.id);
        return;
      }

      trackedRequest?.complete({
        status: "failure",
        errorMessage: error instanceof Error ? error.message : "Unknown scheduler error"
      });
      throw error;
    } finally {
      this.inFlight.delete(monitor.id);
      this.nextRunAt.set(monitor.id, Date.now() + monitor.intervalSeconds * 1000);
    }
  }

  private async executeBoardItem(boardItem: BoardItemDefinition) {
    if (boardItem.source.type === "monitor") {
      return;
    }

    this.boardInFlight.add(boardItem.id);
    const dueAtMs = this.boardNextRunAt.get(boardItem.id) ?? Date.now();
    const trackedRequest = this.observability?.startRequest({
      sourceType: "probe_board_item",
      label: boardItem.source.name,
      target: boardItem.source.type === "http" ? boardItem.source.url : `${boardItem.source.host}:${boardItem.source.port}`,
      method: boardItem.source.type === "http" ? boardItem.source.method : "TCP",
      redirectEnabled: boardItem.source.type === "http" ? boardItem.source.followRedirects : undefined,
      dueAtMs
    });

    try {
      const result = await runProbe(this.toBoardMonitorDefinition(boardItem), this.transport);
      const persistStartedAtMs = Date.now();

      await this.store.insertBoardProbeResult({
        id: result.id,
        boardItemId: boardItem.id,
        startedAt: result.startedAt,
        durationMs: result.durationMs,
        status: result.status,
        statusCode: result.statusCode,
        errorMessage: result.errorMessage,
        assertionResults: result.assertionResults
      });
      trackedRequest?.complete({
        status: result.status === "failure" && /timed out|timeout/i.test(result.errorMessage ?? "") ? "timeout" : result.status,
        statusCode: result.statusCode,
        errorMessage: result.errorMessage,
        executionMs: result.durationMs,
        persistMs: Date.now() - persistStartedAtMs
      });
    } catch (error) {
      if (error instanceof DisallowedNetworkTargetError) {
        trackedRequest?.complete({
          status: "blocked",
          errorMessage: error.message
        });
        this.blockedBoardItems.add(boardItem.id);
        this.unregisterBoardItem(boardItem.id);
        return;
      }

      trackedRequest?.complete({
        status: "failure",
        errorMessage: error instanceof Error ? error.message : "Unknown board item error"
      });
      throw error;
    } finally {
      this.boardInFlight.delete(boardItem.id);
      if (this.boardNextRunAt.has(boardItem.id)) {
        this.boardNextRunAt.set(boardItem.id, Date.now() + boardItem.source.intervalSeconds * 1000);
      }
    }
  }

  private toBoardMonitorDefinition(boardItem: BoardItemDefinition): MonitorDefinition {
    if (boardItem.source.type === "http") {
      assertAllowedHttpTarget(boardItem.source.url);
      return {
        id: boardItem.id,
        type: "http",
        name: boardItem.source.name,
        groupName: boardItem.source.groupName,
        enabled: true,
        url: boardItem.source.url,
        method: boardItem.source.method,
        followRedirects: boardItem.source.followRedirects,
        intervalSeconds: boardItem.source.intervalSeconds,
        timeoutMs: boardItem.source.timeoutMs,
        expectedStatusCodes: boardItem.source.expectedStatusCodes,
        headers: boardItem.source.headers,
        body: boardItem.source.body
      };
    }

    if (boardItem.source.type !== "tcp") {
      throw new Error("Unsupported board item source");
    }

    assertAllowedTcpTarget(boardItem.source.host);
    return {
      id: boardItem.id,
      type: "tcp",
      name: boardItem.source.name,
      groupName: boardItem.source.groupName,
      enabled: true,
      host: boardItem.source.host,
      port: boardItem.source.port,
      intervalSeconds: boardItem.source.intervalSeconds,
      timeoutMs: boardItem.source.timeoutMs
    };
  }
}
