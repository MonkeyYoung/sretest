import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { MonitorDetailPage } from "./monitor-detail-page";

const serviceMocks = vi.hoisted(() => ({
  fetchMonitorDetailMock: vi.fn()
}));

vi.mock("../services/monitors", () => ({
  fetchMonitorDetail: serviceMocks.fetchMonitorDetailMock
}));

describe("MonitorDetailPage", () => {
  beforeEach(() => {
    serviceMocks.fetchMonitorDetailMock.mockReset();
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
      metrics: {
        totalChecks: 4,
        successRate: 75,
        errorRate: 25,
        averageLatencyMs: 180,
        p50LatencyMs: 140,
        p95LatencyMs: 320,
        p99LatencyMs: 450,
        latestStatus: "success",
        displayStatus: "warning"
      },
      recentResults: [
        {
          id: "probe-2",
          startedAt: "2026-03-19T04:03:00.000Z",
          durationMs: 220,
          status: "success",
          statusCode: 200
        },
        {
          id: "probe-1",
          startedAt: "2026-03-19T04:01:00.000Z",
          durationMs: 35,
          status: "failure",
          errorMessage: "Probe failed",
          statusCode: 503
        }
      ],
      recentResultsPage: {
        page: 1,
        pageSize: 10,
        total: 2
      }
    });
  });

  it("requests descending probe time by default", async () => {
    renderPage();

    await screen.findByRole("heading", { name: "Catalog Health" });

    await waitFor(() => {
      expect(serviceMocks.fetchMonitorDetailMock).toHaveBeenCalledWith("catalog-api", 1, 10, "startedAt", "desc");
    });
  });

  it("can sort history by duration ascending", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole("heading", { name: "Catalog Health" });
    await user.click(screen.getByRole("button", { name: "耗时" }));
    await user.click(screen.getByRole("button", { name: "正序" }));

    await waitFor(() => {
      expect(serviceMocks.fetchMonitorDetailMock).toHaveBeenLastCalledWith("catalog-api", 1, 10, "durationMs", "asc");
    });
  });
});

function renderPage() {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={["/monitors/catalog-api"]}>
        <Routes>
          <Route path="/monitors/:id" element={<MonitorDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AppProviders>
  );
}
