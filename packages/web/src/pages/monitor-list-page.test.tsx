import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { AuthProvider } from "../context/auth-provider";
import { MonitorListPage } from "./monitor-list-page";

const serviceMocks = vi.hoisted(() => ({
  updateMonitorEnabledMock: vi.fn().mockResolvedValue(undefined),
  fetchMonitorsMock: vi.fn(),
  fetchCurrentUserMock: vi.fn(),
  loginMock: vi.fn(),
  logoutMock: vi.fn()
}));

const defaultDashboard = {
  summary: {
    totalMonitors: 2,
    degradedMonitors: 1,
    averageSuccessRate: 90,
    averageP95LatencyMs: 220
  },
  monitors: [
    {
      id: "catalog-api",
      type: "http",
      name: "Catalog Health",
      address: "https://example.com/catalog/health",
      groupName: "commerce",
      enabled: true,
      latestStatus: "success",
      successRate: 99,
      averageLatencyMs: 120,
      p95LatencyMs: 210,
      totalChecks: 42
    },
    {
      id: "identity-api",
      type: "http",
      name: "Identity Session",
      address: "https://example.com/identity/session",
      groupName: "platform",
      enabled: true,
      latestStatus: "failure",
      successRate: 80,
      averageLatencyMs: 180,
      p95LatencyMs: 260,
      totalChecks: 24
    },
    {
      id: "disabled-api",
      type: "http",
      name: "Disabled Monitor",
      address: "https://example.com/disabled",
      groupName: "platform",
      latestStatus: "unknown",
      displayStatus: "disabled",
      enabled: false,
      successRate: 0,
      averageLatencyMs: 0,
      p95LatencyMs: 0,
      totalChecks: 0
    }
  ]
};

vi.mock("../services/monitors", () => ({
  fetchMonitors: serviceMocks.fetchMonitorsMock,
  updateMonitorEnabled: serviceMocks.updateMonitorEnabledMock
}));

vi.mock("../services/auth", () => ({
  fetchCurrentUser: serviceMocks.fetchCurrentUserMock,
  login: serviceMocks.loginMock,
  logout: serviceMocks.logoutMock
}));

describe("MonitorListPage", () => {
  beforeEach(() => {
    serviceMocks.fetchMonitorsMock.mockReset();
    serviceMocks.fetchMonitorsMock.mockResolvedValue(defaultDashboard.monitors);
  });

  it("shows only edit and disable actions for enabled monitors", async () => {
    serviceMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "admin",
        role: "admin"
      }
    });

    renderPage();

    await screen.findByText("Catalog Health");
    expect(screen.getByTestId("monitor-list-create")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /删除选中/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^删除$/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /禁\s*用/ }).length).toBeGreaterThan(0);
  });

  it("hides edit and toggle actions for viewer users", async () => {
    serviceMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "viewer",
        role: "viewer"
      }
    });

    renderPage();

    await screen.findByText("Catalog Health");
    expect(screen.queryByTestId("monitor-list-create")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "编辑" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /禁\s*用/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /启\s*用/ })).not.toBeInTheDocument();
  });

  it("disables creating monitors when the monitor limit is reached", async () => {
    serviceMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "admin",
        role: "admin"
      }
    });
    serviceMocks.fetchMonitorsMock.mockResolvedValueOnce(
      Array.from({ length: 200 }, (_, index) => ({
        id: `monitor-${index + 1}`,
        type: "http",
        name: `Monitor ${index + 1}`,
        address: `https://example.com/${index + 1}`,
        groupName: "limit",
        enabled: true,
        latestStatus: "success",
        successRate: 100,
        averageLatencyMs: 120,
        p95LatencyMs: 180,
        totalChecks: 10
      }))
    );

    renderPage();

    expect(await screen.findByTestId("monitor-list-create")).toBeDisabled();
  });

  it("filters disabled monitors and shows enable action for disabled rows", async () => {
    serviceMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "admin",
        role: "admin"
      }
    });

    renderPage(["/monitors?status=disabled"]);

    await screen.findByText("Disabled Monitor");
    expect(screen.getByText("Disabled Monitor")).toBeInTheDocument();

    expect(screen.getByText("Disabled Monitor")).toBeInTheDocument();
    expect(screen.queryByText("Catalog Health")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /启\s*用/ })).toBeInTheDocument();
  });

  it("toggles monitor enabled state from the list action", async () => {
    serviceMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "admin",
        role: "admin"
      }
    });
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Catalog Health");
    await user.click(screen.getAllByRole("button", { name: /禁\s*用/ })[0]);

    await waitFor(() => {
      expect(serviceMocks.updateMonitorEnabledMock).toHaveBeenCalledWith("catalog-api", false);
    });
  });
});

function renderPage(initialEntries = ["/monitors"]) {
  return render(
    <AppProviders>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <MonitorListPage />
        </MemoryRouter>
      </AuthProvider>
    </AppProviders>
  );
}
