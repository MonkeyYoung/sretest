import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { LiveBoardScreenPage } from "./live-board-screen-page";

const serviceMocks = vi.hoisted(() => ({
  fetchBoardDetailMock: vi.fn(),
  fetchMonitorDetailMock: vi.fn(),
  fetchBoardItemDetailMock: vi.fn(),
  fetchMonitorHistoryMock: vi.fn()
}));

vi.mock("../services/boards", () => ({
  fetchBoardDetail: serviceMocks.fetchBoardDetailMock,
  fetchBoardItemDetail: serviceMocks.fetchBoardItemDetailMock
}));

vi.mock("../services/monitors", () => ({
  fetchMonitorDetail: serviceMocks.fetchMonitorDetailMock
}));

describe("LiveBoardScreenPage", () => {
  beforeEach(() => {
    serviceMocks.fetchBoardDetailMock.mockReset();
    serviceMocks.fetchMonitorDetailMock.mockReset();
    serviceMocks.fetchBoardItemDetailMock.mockReset();

    serviceMocks.fetchBoardDetailMock.mockResolvedValue({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: [
        {
          id: "monitor-item-1",
          boardId: "upgrade-window",
          createdAt: "2026-03-19T04:01:00.000Z",
          source: {
            type: "monitor",
            monitorId: "catalog-api"
          },
          monitorSnapshot: {
            id: "catalog-api",
            type: "http",
            name: "Catalog Health",
            groupName: "commerce",
            address: "https://example.com/catalog/health",
            intervalSeconds: 60,
            timeoutMs: 5000,
            followRedirects: true,
            metrics: {
              totalChecks: 42,
              successRate: 99,
              errorRate: 1,
              averageLatencyMs: 120,
              p50LatencyMs: 110,
              p95LatencyMs: 210,
              p99LatencyMs: 240,
              latestStatus: "success",
              displayStatus: "success"
            },
            recentResults: [
              {
                id: "probe-1",
                monitorId: "catalog-api",
                startedAt: "2026-03-19T04:01:00.000Z",
                durationMs: 30,
                status: "success",
                statusCode: 200
              }
            ]
          },
          latestMonitorResult: {
            id: "probe-1",
            monitorId: "catalog-api",
            startedAt: "2026-03-19T04:01:00.000Z",
            durationMs: 30,
            status: "success",
            statusCode: 200
          },
          latestProbeResult: null
        },
        {
          id: "http-item-1",
          boardId: "upgrade-window",
          createdAt: "2026-03-19T04:02:00.000Z",
          source: {
            type: "http",
            name: "Checkout API",
            groupName: "commerce",
            url: "https://example.com/checkout/health",
            method: "GET",
            followRedirects: true,
            intervalSeconds: 60,
            timeoutMs: 5000,
            expectedStatusCodes: [200]
          },
          latestProbeResult: {
            id: "board-probe-1",
            boardItemId: "http-item-1",
            startedAt: "2026-03-19T04:02:00.000Z",
            durationMs: 80,
            status: "failure",
            errorMessage: "Probe failed",
            statusCode: 503
          }
        }
      ]
    });

    serviceMocks.fetchMonitorDetailMock.mockResolvedValue({
      id: "catalog-api",
      name: "Catalog Health",
      type: "http",
      groupName: "commerce",
      address: "https://example.com/catalog/health",
      url: "https://example.com/catalog/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      followRedirects: true,
      metrics: {
        totalChecks: 42,
        successRate: 99,
        errorRate: 1,
        averageLatencyMs: 120,
        p50LatencyMs: 110,
        p95LatencyMs: 210,
        p99LatencyMs: 240,
        latestStatus: "success"
      },
      recentResults: [
        {
          id: "probe-1",
          startedAt: "2026-03-19T04:01:00.000Z",
          durationMs: 30,
          status: "success",
          statusCode: 200
        }
      ]
    });
  });

  it("sorts failing items first and renders fullscreen board chrome", async () => {
    renderPage();

    expect(await screen.findByText("Upgrade Window")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /返回首页/ })).toHaveAttribute("href", "/");

    await waitFor(() => {
      const cardTitles = screen.getAllByRole("heading", { level: 3 });
      expect(cardTitles[0]).toHaveTextContent("Checkout API");
      expect(cardTitles[1]).toHaveTextContent("Catalog Health");
    });
  });

  it("shows an empty state when the live board has no items", async () => {
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });

    renderPage();

    expect(await screen.findByText("还没有看板项目。")).toBeInTheDocument();
  });

  it("opens a history drawer when a fullscreen card is clicked", async () => {
    const user = userEvent.setup();

    renderPage();

    await user.click(await screen.findByRole("button", { name: /Checkout API/i }));

    expect(await screen.findByRole("heading", { name: "Checkout API" })).toBeInTheDocument();
    expect(screen.getByText("Probe failed")).toBeInTheDocument();
    expect(screen.getByText("自动跟随重定向")).toBeInTheDocument();
    expect(screen.getByText("开启")).toBeInTheDocument();
  });
});

function renderPage() {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={["/boards/upgrade-window/live"]}>
        <Routes>
          <Route path="/boards/:id/live" element={<LiveBoardScreenPage />} />
        </Routes>
      </MemoryRouter>
    </AppProviders>
  );
}
