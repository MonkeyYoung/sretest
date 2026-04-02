import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App as AntdApp } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { SystemHealthPage } from "./system-health-page";

const serviceMocks = vi.hoisted(() => ({
  fetchSystemHealthMock: vi.fn(),
  runSystemSelfCheckMock: vi.fn()
}));

vi.mock("../services/system-health", () => ({
  fetchSystemHealth: serviceMocks.fetchSystemHealthMock,
  runSystemSelfCheck: serviceMocks.runSystemSelfCheckMock
}));

describe("SystemHealthPage", () => {
  beforeEach(() => {
    serviceMocks.fetchSystemHealthMock.mockReset();
    serviceMocks.runSystemSelfCheckMock.mockReset();

    serviceMocks.fetchSystemHealthMock.mockResolvedValue({
      summary: {
        apiStatus: "healthy",
        databaseStatus: "healthy",
        schedulerStatus: "running",
        monitorCount: 11,
        boardCount: 4,
        queuedRequestCount: 2,
        inFlightRequestCount: 1,
        overdueRequestCount: 0,
        lastSchedulerRunAt: "2026-03-24T10:00:00.000Z",
        lastSuccessfulProbeAt: "2026-03-24T10:00:02.000Z",
        schedulerDriftMs: 125
      },
      diagnostics: {
        statusCounts: {
          success: 24,
          failure: 3,
          timeout: 1,
          blocked: 0
        },
        stageAverages: {
          queueWaitMs: 320,
          executionMs: 980,
          persistMs: 42,
          totalMs: 1342
        },
        stageMaxima: {
          queueWaitMs: { label: "Queue peak", value: 1200 },
          executionMs: { label: "Exec peak", value: 5000 },
          persistMs: { label: "Persist peak", value: 120 },
          totalMs: { label: "Total peak", value: 6200 }
        },
        failureReasons: [{ reason: "Request timed out", count: 1 }],
        slowRequests: [
          {
            id: "req-2",
            sourceType: "probe_monitor",
            label: "Catalog Health",
            target: "https://example.com/catalog/health",
            status: "timeout",
            durationMs: 5000,
            queueWaitMs: 1200,
            executionMs: 5000,
            persistMs: 120,
            startedAt: "2026-03-24T09:59:00.000Z"
          }
        ]
      },
      latestSelfCheck: null,
      requests: {
        inFlight: [
        ...Array.from({ length: 9 }, (_, index) => ({
          id: `req-${index + 1}`,
          sourceType: "api_console",
          label: `GET https://example.com/health/${index + 1}`,
          target: `https://example.com/health/${index + 1}`,
          status: "running",
          startedAt: "2026-03-24T10:00:03.000Z",
          durationMs: 1520 + index,
          queueWaitMs: 0,
          executionMs: 1520 + index,
          persistMs: 0
        }))
        ],
        recent: [],
        upcoming: [
        {
          id: "upcoming-1",
          sourceType: "probe_monitor",
          label: "Billing Health",
          target: "https://example.com/billing/health",
          nextRunAt: "2026-03-24T10:00:30.000Z",
          waitMs: 25000
        }
        ]
      }
    });
    serviceMocks.runSystemSelfCheckMock.mockResolvedValue({
      status: "healthy",
      startedAt: "2026-03-24T10:00:05.000Z",
      finishedAt: "2026-03-24T10:00:06.000Z",
      durationMs: 1000,
      checks: [
        { key: "api", label: "API", status: "healthy", latencyMs: 5, details: "ok" },
        { key: "database", label: "Database", status: "healthy", latencyMs: 20, details: "ok" },
        { key: "scheduler", label: "Scheduler", status: "healthy", latencyMs: 1, details: "ok" }
      ]
    });
  });

  it("renders the system health overview and live request panels", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <AntdApp>
          <SystemHealthPage />
        </AntdApp>
      </AppProviders>
    );

    expect(await screen.findByRole("heading", { name: "系统自检" })).toBeInTheDocument();
    expect(screen.getByText("调度器")).toBeInTheDocument();
    expect(screen.getByText("排队请求")).toBeInTheDocument();
    expect(screen.getAllByText("执行中请求").length).toBeGreaterThan(0);
    expect(screen.getByText("调度漂移")).toBeInTheDocument();
    expect(screen.getByText("11")).toBeInTheDocument();
    expect(screen.getByText("GET https://example.com/health/1")).toBeInTheDocument();
    expect(screen.queryByText("GET https://example.com/health/9")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看更多" })).toBeInTheDocument();
    expect(screen.getByText("queue 320 ms · exec 980 ms · persist 42 ms")).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes("queue 1200 ms · exec 5000 ms · persist 120 ms"))).toBeInTheDocument();
    expect(serviceMocks.fetchSystemHealthMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "查看更多" }));
    expect(screen.getByText("GET https://example.com/health/9")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "即将发送请求" }));
    expect(screen.getByText("Billing Health")).toBeInTheDocument();
  });

  it("runs a manual self-check from the action area", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <AntdApp>
          <SystemHealthPage />
        </AntdApp>
      </AppProviders>
    );

    await screen.findByRole("heading", { name: "系统自检" });
    await user.click(screen.getByRole("button", { name: "立即执行系统自检" }));

    await waitFor(() => {
      expect(serviceMocks.runSystemSelfCheckMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText("最新自检结果")).toBeInTheDocument();
    expect(screen.getAllByText("healthy").length).toBeGreaterThan(0);
  });
});
