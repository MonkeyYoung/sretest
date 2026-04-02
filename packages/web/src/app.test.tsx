import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { AppProviders } from "./context/app-provider";
import { AuthProvider } from "./context/auth-provider";
import { ApiError } from "./services/http";

vi.mock("./components/latency-chart", () => ({
  LatencyChart: () => <div>Latency chart</div>,
  prepareLatencyChartMonitors: (monitors: unknown[]) => monitors
}));

const authMocks = vi.hoisted(() => ({
  fetchCurrentUserMock: vi.fn(),
  loginMock: vi.fn(),
  logoutMock: vi.fn()
}));

const boardMocks = vi.hoisted(() => ({
  fetchBoardsMock: vi.fn(),
  fetchBoardDetailMock: vi.fn(),
  fetchBoardItemDetailMock: vi.fn(),
  createBoardMock: vi.fn(),
  addBoardItemMock: vi.fn(),
  removeBoardItemMock: vi.fn()
}));

const monitorMocks = vi.hoisted(() => ({
  fetchDashboardMock: vi.fn(),
  fetchMonitorsMock: vi.fn(),
  createMonitorMock: vi.fn(),
  fetchMonitorDetailMock: vi.fn()
}));

const systemHealthMocks = vi.hoisted(() => ({
  fetchSystemHealthMock: vi.fn(),
  runSystemSelfCheckMock: vi.fn()
}));

vi.mock("./services/auth", () => ({
  fetchCurrentUser: authMocks.fetchCurrentUserMock,
  login: authMocks.loginMock,
  logout: authMocks.logoutMock
}));

vi.mock("./services/boards", () => ({
  fetchBoards: boardMocks.fetchBoardsMock,
  fetchBoardDetail: boardMocks.fetchBoardDetailMock,
  fetchBoardItemDetail: boardMocks.fetchBoardItemDetailMock,
  createBoard: boardMocks.createBoardMock,
  addBoardItem: boardMocks.addBoardItemMock,
  removeBoardItem: boardMocks.removeBoardItemMock
}));

vi.mock("./services/monitors", () => ({
  fetchDashboard: monitorMocks.fetchDashboardMock,
  fetchMonitors: monitorMocks.fetchMonitorsMock,
  createMonitor: monitorMocks.createMonitorMock,
  fetchMonitorDetail: monitorMocks.fetchMonitorDetailMock
}));

vi.mock("./services/system-health", () => ({
  fetchSystemHealth: systemHealthMocks.fetchSystemHealthMock,
  runSystemSelfCheck: systemHealthMocks.runSystemSelfCheckMock
}));

describe("App", () => {
  beforeEach(() => {
    window.localStorage.clear();
    authMocks.fetchCurrentUserMock.mockResolvedValue({
      user: {
        username: "admin",
        role: "admin"
      }
    });
    authMocks.loginMock.mockReset();
    authMocks.logoutMock.mockResolvedValue(undefined);
    boardMocks.fetchBoardsMock.mockReset();
    boardMocks.fetchBoardDetailMock.mockReset();
    boardMocks.fetchBoardItemDetailMock.mockReset();
    boardMocks.createBoardMock.mockReset();
    boardMocks.addBoardItemMock.mockReset();
    boardMocks.removeBoardItemMock.mockReset();
    boardMocks.fetchBoardsMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z"
      }
    ]);
    boardMocks.fetchBoardDetailMock.mockResolvedValue({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });
    monitorMocks.fetchDashboardMock.mockReset();
    monitorMocks.fetchMonitorsMock.mockReset();
    monitorMocks.createMonitorMock.mockReset();
    monitorMocks.fetchMonitorDetailMock.mockReset();
    systemHealthMocks.fetchSystemHealthMock.mockReset();
    systemHealthMocks.runSystemSelfCheckMock.mockReset();
    monitorMocks.fetchDashboardMock.mockResolvedValue({
      summary: {
        totalMonitors: 2,
        degradedMonitors: 1,
        averageSuccessRate: 97.5,
        averageP95LatencyMs: 280
      },
      monitors: [
        {
          id: "catalog-api",
          type: "http",
          name: "Catalog Health",
          address: "https://example.com/catalog/health",
          groupName: "commerce",
          latestStatus: "success",
          successRate: 99,
          p95LatencyMs: 210,
          averageLatencyMs: 160,
          totalChecks: 120
        }
      ],
      liveBoards: [
        {
          id: "upgrade-window",
          name: "Upgrade Window",
          createdAt: "2026-03-19T04:00:00.000Z",
          displayOrder: null,
          rotationAnchorAt: "2026-03-19T04:00:00.000Z",
          totalItems: 1,
          healthyItems: 1,
          rank: 3,
          items: [
            {
              id: "board-item-1",
              title: "Catalog Health",
              sourceKind: "monitor",
              groupName: "commerce",
              addressLine: "https://example.com/catalog/health",
              createdAt: "2026-03-19T04:00:00.000Z",
              durationMs: 35,
              errorMessage: null,
              intervalSeconds: 60,
              startedAt: "2026-03-19T04:01:00.000Z",
              status: "success",
              rank: 3
            }
          ]
        }
      ]
    });
    monitorMocks.fetchMonitorDetailMock.mockResolvedValue({
      id: "catalog-api",
      name: "Catalog Health",
      type: "http",
      groupName: "commerce",
      address: "https://example.com/catalog/health",
      url: "https://example.com/catalog/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200],
      metrics: {
        totalChecks: 120,
        successRate: 99,
        errorRate: 1,
        averageLatencyMs: 160,
        p50LatencyMs: 130,
        p95LatencyMs: 210,
        p99LatencyMs: 240,
        latestStatus: "success"
      },
      recentResults: [
        {
          id: "probe-1",
          startedAt: "2026-03-19T04:01:00.000Z",
          durationMs: 35,
          status: "success",
          statusCode: 200
        }
      ]
    });
    monitorMocks.fetchMonitorsMock.mockResolvedValue([
      {
        id: "catalog-api",
        type: "http",
        name: "Catalog Health",
        address: "https://example.com/catalog/health",
        groupName: "commerce",
        enabled: true,
        latestStatus: "success",
        displayStatus: "success",
        successRate: 99,
        p95LatencyMs: 210,
        averageLatencyMs: 160,
        totalChecks: 120
      }
    ]);
    systemHealthMocks.fetchSystemHealthMock.mockResolvedValue({
      summary: {
        apiStatus: "healthy",
        databaseStatus: "healthy",
        schedulerStatus: "running",
        monitorCount: 2,
        boardCount: 1,
        queuedRequestCount: 0,
        inFlightRequestCount: 0,
        overdueRequestCount: 0,
        lastSchedulerRunAt: "2026-03-24T09:00:00.000Z",
        lastSuccessfulProbeAt: "2026-03-24T09:00:00.000Z",
        schedulerDriftMs: 0
      },
      diagnostics: {
        statusCounts: { success: 2, failure: 0, timeout: 0, blocked: 0 },
        stageAverages: {
          queueWaitMs: 0,
          executionMs: 0,
          persistMs: 0,
          totalMs: 0
        },
        stageMaxima: {
          queueWaitMs: null,
          executionMs: null,
          persistMs: null,
          totalMs: null
        },
        failureReasons: [],
        slowRequests: []
      },
      latestSelfCheck: null,
      requests: {
        inFlight: [],
        recent: [],
        upcoming: []
      }
    });
    systemHealthMocks.runSystemSelfCheckMock.mockResolvedValue({
      status: "healthy",
      startedAt: "2026-03-24T09:00:00.000Z",
      finishedAt: "2026-03-24T09:00:01.000Z",
      durationMs: 1000,
      checks: [
        { key: "api", label: "API", status: "healthy", latencyMs: 3, details: "ok" },
        { key: "database", label: "Database", status: "healthy", latencyMs: 12, details: "ok" },
        { key: "scheduler", label: "Scheduler", status: "healthy", latencyMs: 1, details: "ok" }
      ]
    });
  });

  it("renders the overview dashboard metrics", async () => {
    renderWithProviders("/");

    expect(await screen.findByText("SRE Monitor")).toBeInTheDocument();
    expect(await screen.findByRole("menuitem", { name: /总览/i })).toBeInTheDocument();
    expect(await screen.findByTestId("toolbar-security-rules-button")).toBeInTheDocument();
    expect(screen.getByTestId("workspace-toolbar")).toHaveAttribute("data-toolbar-rounded", "true");
  });

  it("switches language and theme from the global controls", async () => {
    const user = userEvent.setup();

    renderWithProviders("/");

    await screen.findByText("SRE Monitor");
    expect(screen.getByText("运维控制台")).toBeInTheDocument();
    expect(screen.getByText("统一查看健康状态、延迟趋势与接口调试结果。")).toBeInTheDocument();
    expect(screen.getByText("CN")).toBeInTheDocument();
    expect(screen.getByText("浅色")).toBeInTheDocument();

    await user.click(screen.getByText("浅色"));
    expect(document.documentElement.dataset.theme).toBe("dark");

    await user.click(screen.getByRole("button", { name: /global cn/i }));
    expect(await screen.findByText("Operations Console")).toBeInTheDocument();
    expect(
      await screen.findByText("Unified visibility for health, latency, and API diagnostics.")
    ).toBeInTheDocument();
    expect(await screen.findByRole("menuitem", { name: /overview/i })).toBeInTheDocument();
  });

  it("includes the developer tools entry in the sidebar", async () => {
    renderWithProviders("/");

    expect(await screen.findByRole("menuitem", { name: /开发者工具/i })).toBeInTheDocument();
    expect(screen.getByTestId("workspace-sidebar")).toHaveAttribute("data-sidebar-fixed", "sticky");
    expect(screen.getByTestId("workspace-sidebar")).toHaveAttribute("data-sidebar-fill", "viewport");
    expect(screen.getByRole("menuitem", { name: /系统自检/i })).toBeInTheDocument();
    expect(screen.getByTestId("toolbar-security-rules-button")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /审计日志/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /配置/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("toolbar-user-panel")).toBeInTheDocument();
    expect(screen.getByTestId("toolbar-user-button")).toBeInTheDocument();
    expect(screen.getByText("admin")).toBeInTheDocument();
    expect(screen.getByText("退出登录")).toBeInTheDocument();
  });

  it("loads the system health route for admin users", async () => {
    renderWithProviders("/system-health");

    expect(await screen.findByRole("heading", { name: /系统自检/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /立即执行系统自检/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(systemHealthMocks.fetchSystemHealthMock).toHaveBeenCalled();
    });
  });

  it("loads the board list route and board service data", async () => {
    boardMocks.fetchBoardsMock.mockResolvedValueOnce([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z"
      }
    ]);
    boardMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });

    renderWithProviders("/boards");

    expect(await screen.findByRole("menuitem", { name: /实时看板/i })).toBeInTheDocument();
    expect(await screen.findByTestId("boards-header-create")).toBeInTheDocument();
    expect((await screen.findAllByText("Upgrade Window")).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(boardMocks.fetchBoardsMock).toHaveBeenCalledTimes(1);
    });
  });

  it("loads the board detail route and board detail service data", async () => {
    boardMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: [
        {
          id: "board-item-1",
          boardId: "upgrade-window",
          createdAt: "2026-03-19T04:01:00.000Z",
          source: {
            type: "monitor",
            monitorId: "catalog-api"
          },
          latestProbeResult: {
            id: "probe-1",
            boardItemId: "board-item-1",
            startedAt: "2026-03-19T04:01:00.000Z",
            durationMs: 25,
            status: "success"
          }
        }
      ]
    });

    renderWithProviders("/boards/upgrade-window");

    expect(await screen.findByRole("heading", { name: "Upgrade Window" })).toBeInTheDocument();
    expect(screen.getByText("Monitor catalog-api")).toBeInTheDocument();
    expect(screen.getByText("success at 2026-03-19T04:01:00.000Z")).toBeInTheDocument();
    await waitFor(() => {
      expect(boardMocks.fetchBoardDetailMock).toHaveBeenCalledWith("upgrade-window");
    });
  });

  it("renders the live board screen without the workspace shell", async () => {
    boardMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });

    renderWithProviders("/boards/upgrade-window/live");

    expect(await screen.findByText("Upgrade Window")).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /总览/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("toolbar-security-rules-button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /返回首页/ })).toHaveAttribute("href", "/");
  });

  it("shows a not found state for missing board detail", async () => {
    boardMocks.fetchBoardDetailMock.mockRejectedValueOnce(new ApiError(404, "Board not found"));

    renderWithProviders("/boards/missing");

    expect(await screen.findByText("Board not found")).toBeInTheDocument();
    await waitFor(() => {
      expect(boardMocks.fetchBoardDetailMock).toHaveBeenCalledWith("missing");
    });
  });

  it("hides the audit logs entry for viewer users", async () => {
    authMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "viewer",
        role: "viewer"
      }
    });

    renderWithProviders("/");

    expect(await screen.findByTestId("toolbar-security-rules-button")).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /审计日志/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /系统自检/i })).not.toBeInTheDocument();
  });

  it("navigates to live boards from the sidebar for viewer users", async () => {
    authMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "viewer",
        role: "viewer"
      }
    });
    boardMocks.fetchBoardsMock.mockResolvedValueOnce([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z"
      }
    ]);
    boardMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });

    const user = userEvent.setup();

    renderWithProviders("/");

    await screen.findByTestId("toolbar-security-rules-button");
    await user.click(screen.getByRole("menuitem", { name: /实时看板/i }));

    expect(await screen.findByTestId("boards-header-create")).toBeInTheDocument();
  });

  it("renders the login page when there is no session", async () => {
    authMocks.fetchCurrentUserMock.mockRejectedValueOnce(new ApiError(401, "Authentication required"));

    renderWithProviders("/");

    expect(await screen.findByRole("heading", { name: "欢迎回来" })).toBeInTheDocument();
    expect(screen.getByText("API 检测控制台")).toBeInTheDocument();
    expect(screen.getByText("监控项")).toBeInTheDocument();
    expect(screen.getByText("巡检频率")).toBeInTheDocument();
    expect(screen.getByText("检测覆盖")).toBeInTheDocument();
    expect(screen.getByLabelText("用户名")).toBeInTheDocument();
    expect(screen.getByLabelText("密码")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /登\s*录/ })).not.toHaveClass("ant-btn-block");
  });

  it("shows a create-monitor button in monitor list for admin users", async () => {
    renderWithProviders("/monitors");

    expect(await screen.findByText("Catalog Health")).toBeInTheDocument();
    expect(screen.getByTestId("monitor-list-create")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "创建监控项" })).toBeInTheDocument();
  });

  it("hides the create-monitor button in monitor list for viewer users", async () => {
    authMocks.fetchCurrentUserMock.mockResolvedValueOnce({
      user: {
        username: "viewer",
        role: "viewer"
      }
    });

    renderWithProviders("/monitors");

    expect(await screen.findByText("Catalog Health")).toBeInTheDocument();
    expect(screen.queryByTestId("monitor-list-create")).not.toBeInTheDocument();
  });

  it("hydrates the saved dark theme from storage", async () => {
    window.localStorage.setItem("apitest.theme", "dark");

    renderWithProviders("/");

    await screen.findByText("SRE Monitor");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});

function renderWithProviders(initialEntry: string) {
  return render(
    <AppProviders>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </AppProviders>
  );
}
