import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { AuthProvider } from "../context/auth-provider";
import { ApiError } from "../services/http";
import { BoardsPage } from "./boards-page";

const serviceMocks = vi.hoisted(() => ({
  fetchCurrentUserMock: vi.fn(),
  fetchBoardsMock: vi.fn(),
  fetchBoardSummariesMock: vi.fn(),
  createBoardMock: vi.fn(),
  reorderBoardsMock: vi.fn(),
  resetBoardOrderMock: vi.fn(),
  updateBoardMock: vi.fn(),
  deleteBoardMock: vi.fn(),
  fetchBoardDetailMock: vi.fn(),
  fetchDashboardMock: vi.fn(),
  fetchMonitorDetailMock: vi.fn(),
  createMonitorMock: vi.fn(),
  addBoardItemMock: vi.fn(),
  removeBoardItemMock: vi.fn()
}));

vi.mock("../services/auth", () => ({
  fetchCurrentUser: serviceMocks.fetchCurrentUserMock,
  login: vi.fn(),
  logout: vi.fn()
}));

vi.mock("../services/boards", () => ({
  fetchBoards: serviceMocks.fetchBoardsMock,
  fetchBoardSummaries: serviceMocks.fetchBoardSummariesMock,
  createBoard: serviceMocks.createBoardMock,
  reorderBoards: serviceMocks.reorderBoardsMock,
  resetBoardOrder: serviceMocks.resetBoardOrderMock,
  updateBoard: serviceMocks.updateBoardMock,
  deleteBoard: serviceMocks.deleteBoardMock,
  fetchBoardDetail: serviceMocks.fetchBoardDetailMock,
  addBoardItem: serviceMocks.addBoardItemMock,
  removeBoardItem: serviceMocks.removeBoardItemMock
}));

vi.mock("../services/monitors", () => ({
  fetchDashboard: serviceMocks.fetchDashboardMock,
  fetchMonitorDetail: serviceMocks.fetchMonitorDetailMock,
  createMonitor: serviceMocks.createMonitorMock
}));

describe("BoardsPage", () => {
  beforeEach(() => {
    vi.useRealTimers();
    serviceMocks.fetchCurrentUserMock.mockReset();
    serviceMocks.fetchBoardsMock.mockReset();
    serviceMocks.fetchBoardSummariesMock.mockReset();
    serviceMocks.createBoardMock.mockReset();
    serviceMocks.reorderBoardsMock.mockReset();
    serviceMocks.resetBoardOrderMock.mockReset();
    serviceMocks.updateBoardMock.mockReset();
    serviceMocks.deleteBoardMock.mockReset();
    serviceMocks.fetchBoardDetailMock.mockReset();
    serviceMocks.fetchDashboardMock.mockReset();
    serviceMocks.fetchMonitorDetailMock.mockReset();
    serviceMocks.createMonitorMock.mockReset();
    serviceMocks.addBoardItemMock.mockReset();
    serviceMocks.removeBoardItemMock.mockReset();

    serviceMocks.fetchCurrentUserMock.mockResolvedValue({
      user: {
        username: "admin",
        role: "admin"
      }
    });
    serviceMocks.fetchBoardsMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z"
      }
    ]);
    serviceMocks.fetchBoardSummariesMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z",
        totalItems: 3,
        healthyItems: 2
      }
    ]);
    serviceMocks.createBoardMock.mockResolvedValue({
      id: "zero-downtime",
      name: "Zero Downtime",
      displayOrder: null,
      createdAt: "2026-03-19T05:00:00.000Z"
    });
    serviceMocks.reorderBoardsMock.mockImplementation(async (orderedIds: string[]) =>
      orderedIds.map((id, index) => ({
        id,
        name: id === "upgrade-window" ? "Upgrade Window" : `Board ${index + 1}`,
        displayOrder: index,
        createdAt: "2026-03-19T04:00:00.000Z"
      }))
    );
    serviceMocks.resetBoardOrderMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z"
      }
    ]);
    serviceMocks.fetchBoardDetailMock.mockResolvedValue({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });
    serviceMocks.fetchDashboardMock.mockResolvedValue({
      summary: {
        totalMonitors: 1,
        degradedMonitors: 0,
        averageSuccessRate: 99,
        averageP95LatencyMs: 180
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
          averageLatencyMs: 120,
          p95LatencyMs: 210,
          totalChecks: 42,
          intervalSeconds: 60,
          timeoutMs: 5000,
          enabled: true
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
      enabled: true,
      intervalSeconds: 60,
      timeoutMs: 5000,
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
          durationMs: 35,
          status: "success",
          statusCode: 200
        }
      ],
      recentResultsPage: {
        page: 1,
        pageSize: 10,
        total: 1
      }
    });
    serviceMocks.addBoardItemMock.mockResolvedValue({
      id: "board-item-1",
      boardId: "upgrade-window",
      createdAt: "2026-03-19T05:10:00.000Z",
      source: {
        type: "monitor",
        monitorId: "catalog-api"
      }
    });
  });

  it("creates a board from the board form", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByTestId("boards-header-create");
    expect(screen.queryByLabelText("看板名称")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("boards-header-create"));
    await user.type(screen.getByLabelText("看板名称"), "Zero Downtime");
    await user.click(screen.getByTestId("board-form-submit"));

    await waitFor(() => {
      expect(serviceMocks.createBoardMock).toHaveBeenCalledWith({ name: "Zero Downtime" });
    });
  });

  it("edits the selected board from the detail heading instead of the list", async () => {
    const user = userEvent.setup();
    serviceMocks.updateBoardMock.mockResolvedValue({
      id: "upgrade-window",
      name: "Upgrade Window Renamed",
      createdAt: "2026-03-19T04:00:00.000Z"
    });
    serviceMocks.fetchBoardDetailMock
      .mockResolvedValueOnce({
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z",
        items: []
      })
      .mockResolvedValueOnce({
        id: "upgrade-window",
        name: "Upgrade Window Renamed",
        createdAt: "2026-03-19T04:00:00.000Z",
        items: []
      });

    renderPage();

    expect(await screen.findByRole("heading", { name: "Upgrade Window" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "编辑" })).not.toBeInTheDocument();

    await user.click(screen.getByTestId("board-detail-title-button"));
    const nameInput = await screen.findByLabelText("看板名称");
    await user.clear(nameInput);
    await user.type(nameInput, "Upgrade Window Renamed");
    await user.click(screen.getByTestId("board-inline-save"));

    await waitFor(() => {
      expect(serviceMocks.updateBoardMock).toHaveBeenCalledWith("upgrade-window", {
        name: "Upgrade Window Renamed"
      });
    });
  });

  it("does not show a manual refresh button in board detail", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Upgrade Window" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "刷新目录" })).not.toBeInTheDocument();
  });

  it("shows board deletion in the detail header instead of the board list", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Upgrade Window" })).toBeInTheDocument();
    const boardsCatalog = screen.getByText("看板列表").closest(".ant-card-body");
    expect(boardsCatalog).not.toBeNull();
    expect(within(boardsCatalog as HTMLElement).queryByRole("button", { name: "删除" })).not.toBeInTheDocument();

    const detailCard = screen.getByText("看板详情").closest(".ant-card-body");
    expect(detailCard).not.toBeNull();
    expect(within(detailCard as HTMLElement).queryByRole("link", { name: "全屏模式" })).not.toBeInTheDocument();
    expect(within(detailCard as HTMLElement).getByRole("button", { name: "删除" })).toBeInTheDocument();
  });

  it("shows the full screen mode link on the selected board row", async () => {
    renderPage();

    const boardsCatalog = await screen.findByText("看板列表");
    const boardRow = within(boardsCatalog.closest(".ant-card-body") as HTMLElement)
      .getByRole("button", { name: /Upgrade Window/i })
      .closest(".boards-list__item");
    expect(boardRow).not.toBeNull();
    expect(boardRow).toHaveClass("boards-list__item--resource");
    expect(within(boardRow as HTMLElement).getByTestId("boards-list-summary-upgrade-window")).toBeInTheDocument();
    expect(within(boardRow as HTMLElement).getByTestId("boards-list-actions-upgrade-window")).toBeInTheDocument();
    expect(within(boardRow as HTMLElement).getByRole("link", { name: "全屏模式" })).toHaveAttribute(
      "href",
      "/boards/upgrade-window/live?from=boards"
    );
    expect(boardRow as HTMLElement).toHaveTextContent("成功总数 2 / 3");
    expect(within(boardRow as HTMLElement).queryByText("3/19/2026, 12:00:00 PM")).not.toBeInTheDocument();
    expect(screen.getByText(/开始时间/)).toBeInTheDocument();
  });

  it("does not fall back to a page-level spinner when switching boards", async () => {
    const user = userEvent.setup();
    let resolveSecondBoard: ((value: {
      id: string;
      name: string;
      createdAt: string;
      items: Array<never>;
    }) => void) | undefined;

    serviceMocks.fetchBoardsMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z"
      },
      {
        id: "search-window",
        name: "Search Window",
        createdAt: "2026-03-19T06:00:00.000Z"
      }
    ]);
    serviceMocks.fetchBoardSummariesMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z",
        totalItems: 3,
        healthyItems: 2
      },
      {
        id: "search-window",
        name: "Search Window",
        createdAt: "2026-03-19T06:00:00.000Z",
        totalItems: 1,
        healthyItems: 1
      }
    ]);
    serviceMocks.fetchBoardDetailMock.mockImplementation((boardId: string) => {
      if (boardId === "search-window") {
        return new Promise<{
          id: string;
          name: string;
          createdAt: string;
          items: Array<never>;
        }>((resolve) => {
          resolveSecondBoard = resolve;
        });
      }

      return Promise.resolve({
        id: "upgrade-window",
        name: "Upgrade Window",
        createdAt: "2026-03-19T04:00:00.000Z",
        items: []
      });
    });

    renderPage();

    expect(await screen.findByRole("heading", { name: "Upgrade Window" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Search Window/i }));

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Search Window" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加项目" })).toBeInTheDocument();

    if (resolveSecondBoard) {
      resolveSecondBoard({
        id: "search-window",
        name: "Search Window",
        createdAt: "2026-03-19T06:00:00.000Z",
        items: []
      });
    }

    expect(await screen.findByRole("heading", { name: "Search Window" })).toBeInTheDocument();
  });

  it("adds an existing monitor item to the selected board", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByRole("heading", { name: "Upgrade Window" });
    await user.click(screen.getByRole("button", { name: "添加项目" }));

    await waitFor(() => {
      expect(serviceMocks.addBoardItemMock).toHaveBeenCalledWith("upgrade-window", {
        source: {
          type: "monitor",
          monitorId: "catalog-api"
        }
      });
    });
  });

  it("degrades gracefully when a board still references a deleted monitor", async () => {
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: [
        {
          id: "board-item-missing",
          boardId: "upgrade-window",
          createdAt: "2026-03-19T05:10:00.000Z",
          source: {
            type: "monitor",
            monitorId: "missing-monitor"
          },
          monitorSnapshot: null,
          latestMonitorMetrics: null,
          latestMonitorResult: null
        }
      ]
    });
    serviceMocks.fetchMonitorDetailMock.mockRejectedValueOnce(new ApiError(404, "Monitor not found"));

    renderPage();

    expect(await screen.findByRole("heading", { name: "已删除监控项" })).toBeInTheDocument();
    expect(
      screen.getByText("这个看板项目仍然引用了一个已经不存在的监控项。")
    ).toBeInTheDocument();
    expect(screen.queryByText("Monitor not found")).not.toBeInTheDocument();
  });

  it("shows disabled monitor semantics when a board item references a disabled monitor", async () => {
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: [
        {
          id: "board-item-1",
          boardId: "upgrade-window",
          createdAt: "2026-03-19T05:10:00.000Z",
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
            enabled: false,
            metrics: {
              totalChecks: 42,
              successRate: 99,
              errorRate: 1,
              averageLatencyMs: 120,
              p50LatencyMs: 110,
              p95LatencyMs: 210,
              p99LatencyMs: 240,
              latestStatus: "unknown",
              displayStatus: "disabled"
            },
            recentResults: [
              {
                id: "probe-1",
                monitorId: "catalog-api",
                startedAt: "2026-03-19T04:01:00.000Z",
                durationMs: 35,
                status: "success",
                statusCode: 200
              }
            ]
          },
          latestMonitorMetrics: {
            totalChecks: 42,
            successRate: 99,
            errorRate: 1,
            averageLatencyMs: 120,
            p50LatencyMs: 110,
            p95LatencyMs: 210,
            p99LatencyMs: 240,
            latestStatus: "unknown",
            displayStatus: "disabled"
          },
          latestMonitorResult: {
            id: "probe-1",
            monitorId: "catalog-api",
            startedAt: "2026-03-19T04:01:00.000Z",
            durationMs: 35,
            status: "success",
            statusCode: 200
          },
          latestProbeResult: null
        }
      ]
    });
    serviceMocks.fetchDashboardMock.mockResolvedValueOnce({
      summary: {
        totalMonitors: 0,
        degradedMonitors: 0,
        averageSuccessRate: 0,
        averageP95LatencyMs: 0
      },
      monitors: []
    });

    renderPage();

    expect(await screen.findByText("Catalog Health")).toBeInTheDocument();
    expect(screen.getAllByText("已禁用").length).toBeGreaterThan(0);
    expect(screen.getByText("这个看板项目引用了一个已被禁用的监控项。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移出" })).toBeInTheDocument();
  });

  it("creates a new monitor and attaches it to the selected board", async () => {
    const user = userEvent.setup();
    serviceMocks.createMonitorMock.mockResolvedValueOnce({
      id: "redis-port",
      name: "Redis Port",
      type: "http",
      groupName: "cache",
      address: "https://example.com/redis/health",
      url: "https://example.com/redis/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200],
      metrics: {
        totalChecks: 0,
        successRate: 0,
        errorRate: 0,
        averageLatencyMs: 0,
        p50LatencyMs: 0,
        p95LatencyMs: 0,
        p99LatencyMs: 0,
        latestStatus: "unknown"
      },
      recentResults: [],
      recentResultsPage: {
        page: 1,
        pageSize: 10,
        total: 0
      }
    });

    renderPage();

    await screen.findByRole("heading", { name: "Upgrade Window" });
    await user.click(screen.getByRole("button", { name: "新增监控项" }));
    await user.type(screen.getByLabelText("名称"), "Redis Port");
    await user.type(screen.getByLabelText("分组"), "cache");
    await user.type(screen.getByLabelText("地址"), "https://example.com/redis/health");
    await user.click(screen.getByLabelText("请求头（JSON）"));
    await user.paste('{"Authorization":"Bearer token"}');
    await user.click(screen.getByLabelText("请求体"));
    await user.paste('{"ping":true}');
    await user.clear(screen.getByLabelText("间隔（秒）"));
    await user.type(screen.getByLabelText("间隔（秒）"), "60");
    await user.clear(screen.getByLabelText("超时（毫秒）"));
    await user.type(screen.getByLabelText("超时（毫秒）"), "5000");
    await user.click(screen.getByRole("button", { name: "创建监控项" }));

    await waitFor(() => {
      expect(serviceMocks.createMonitorMock).toHaveBeenCalledWith({
        type: "http",
        name: "Redis Port",
        groupName: "cache",
        url: "https://example.com/redis/health",
        method: "GET",
        intervalSeconds: 60,
        timeoutMs: 5000,
        followRedirects: false,
        expectedStatusCodes: [200],
        headers: {
          Authorization: "Bearer token"
        },
        body: '{"ping":true}'
      });
      expect(serviceMocks.addBoardItemMock).toHaveBeenCalledWith("upgrade-window", {
        source: {
          type: "monitor",
          monitorId: "redis-port"
        }
      });
    });

    expect(screen.getByLabelText("名称")).toHaveValue("");
    expect(screen.getByLabelText("分组")).toHaveValue("");
    expect(screen.getByLabelText("地址")).toHaveValue("");
  }, 10000);

  it("paginates the board list by ten items", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValueOnce(
      Array.from({ length: 11 }, (_, index) => ({
        id: `board-${index + 1}`,
        name: `Board ${index + 1}`,
        createdAt: `2026-03-19T04:${String(index).padStart(2, "0")}:00.000Z`
      }))
    );
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "board-1",
      name: "Board 1",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });
    const user = userEvent.setup();

    renderPage();

    await screen.findByTestId("boards-header-create");
    expect(screen.getByText("Board 10")).toBeInTheDocument();
    expect(screen.queryByText("Board 11")).not.toBeInTheDocument();

    await user.click(screen.getByTitle("2"));

    const boardsCatalog = screen.getByText("看板列表").closest(".ant-card-body") as HTMLElement | null;
    expect(boardsCatalog).not.toBeNull();
    if (!boardsCatalog) {
      throw new Error("Expected boards catalog container");
    }

    expect(await within(boardsCatalog).findByText("Board 11")).toBeInTheDocument();
    expect(within(boardsCatalog).queryByText("Board 1")).not.toBeInTheDocument();
  });

  it("renders the boards list fullscreen action as an icon button", async () => {
    renderPage();

    const actions = await screen.findByTestId("boards-list-actions-upgrade-window");
    expect(within(actions).getByRole("link", { name: "全屏模式" })).toBeInTheDocument();
    expect(within(actions).queryByText("全屏模式")).not.toBeInTheDocument();
  });

  it("persists a dragged board order from the boards list", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z"
      },
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: null,
        createdAt: "2026-03-19T06:00:00.000Z"
      }
    ]);
    serviceMocks.fetchBoardSummariesMock.mockResolvedValue([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z",
        totalItems: 3,
        healthyItems: 2
      },
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: null,
        createdAt: "2026-03-19T06:00:00.000Z",
        totalItems: 1,
        healthyItems: 1
      }
    ]);
    serviceMocks.reorderBoardsMock.mockResolvedValueOnce([
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: 0,
        createdAt: "2026-03-19T06:00:00.000Z"
      },
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: 1,
        createdAt: "2026-03-19T04:00:00.000Z"
      }
    ]);

    renderPage();

    const sourceRow = (await screen.findByTestId("boards-list-summary-upgrade-window")).closest(".boards-list__item");
    const targetRow = (await screen.findByTestId("boards-list-summary-search-window")).closest(".boards-list__item");
    expect(sourceRow).not.toBeNull();
    expect(targetRow).not.toBeNull();

    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "upgrade-window")
    };
    vi.spyOn(targetRow as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 58,
      top: 100,
      left: 0,
      right: 320,
      bottom: 158,
      x: 0,
      y: 100,
      toJSON: () => ({})
    } as DOMRect);

    fireEvent.dragStart(sourceRow as HTMLElement, { dataTransfer });
    fireEvent.dragOver(targetRow as HTMLElement, { dataTransfer, clientY: 146 });
    expect(targetRow).toHaveClass("boards-list__item--drop-target");
    fireEvent.drop(targetRow as HTMLElement, { dataTransfer });

    await waitFor(() => {
      expect(serviceMocks.reorderBoardsMock).toHaveBeenCalledWith(["search-window", "upgrade-window"]);
    });
  });

  it("shows a simplified placeholder slot while dragging a board in the list", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValueOnce([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z"
      },
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: null,
        createdAt: "2026-03-19T06:00:00.000Z"
      }
    ]);
    serviceMocks.fetchBoardSummariesMock.mockResolvedValueOnce([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z",
        totalItems: 3,
        healthyItems: 2
      },
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: null,
        createdAt: "2026-03-19T06:00:00.000Z",
        totalItems: 1,
        healthyItems: 1
      }
    ]);

    renderPage();

    const sourceRow = (await screen.findByTestId("boards-list-summary-upgrade-window")).closest(".boards-list__item");
    const targetRow = (await screen.findByTestId("boards-list-summary-search-window")).closest(".boards-list__item");
    expect(sourceRow).not.toBeNull();
    expect(targetRow).not.toBeNull();

    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "upgrade-window")
    };
    vi.spyOn(targetRow as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 58,
      top: 100,
      left: 0,
      right: 320,
      bottom: 158,
      x: 0,
      y: 100,
      toJSON: () => ({})
    } as DOMRect);

    fireEvent.dragStart(sourceRow as HTMLElement, { dataTransfer });
    fireEvent.dragOver(targetRow as HTMLElement, { dataTransfer, clientY: 146 });

    expect(sourceRow).toHaveClass("boards-list__item--placeholder-shell");
    expect(targetRow).toHaveClass("boards-list__item--drop-target");
    expect(document.querySelector(".boards-list__item-placeholder")).toBeNull();
  });

  it("only drops a dragged board after a visible drop target has been activated", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValueOnce([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z"
      },
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: null,
        createdAt: "2026-03-19T06:00:00.000Z"
      }
    ]);
    serviceMocks.fetchBoardSummariesMock.mockResolvedValueOnce([
      {
        id: "upgrade-window",
        name: "Upgrade Window",
        displayOrder: null,
        createdAt: "2026-03-19T04:00:00.000Z",
        totalItems: 3,
        healthyItems: 2
      },
      {
        id: "search-window",
        name: "Search Window",
        displayOrder: null,
        createdAt: "2026-03-19T06:00:00.000Z",
        totalItems: 1,
        healthyItems: 1
      }
    ]);

    renderPage();
    expect(await screen.findByRole("heading", { name: "Upgrade Window" })).toBeInTheDocument();

    const sourceRow = (await screen.findByTestId("boards-list-summary-upgrade-window")).closest(".boards-list__item");
    const targetRow = (await screen.findByTestId("boards-list-summary-search-window")).closest(".boards-list__item");
    expect(sourceRow).not.toBeNull();
    expect(targetRow).not.toBeNull();

    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "upgrade-window")
    };
    fireEvent.dragStart(sourceRow as HTMLElement, { dataTransfer });
    expect(targetRow).not.toHaveClass("boards-list__item--drop-target");
    fireEvent.drop(targetRow as HTMLElement, { dataTransfer });

    expect(serviceMocks.reorderBoardsMock).not.toHaveBeenCalled();
  });

  it("opens a drawer instead of navigating when a board monitor card is clicked", async () => {
    const user = userEvent.setup();
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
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
          }
        }
      ]
    });
    serviceMocks.fetchMonitorDetailMock.mockResolvedValueOnce({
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
      ],
      recentResultsPage: {
        page: 1,
        pageSize: 10,
        total: 1
      }
    });

    renderPage();

    await user.click(await screen.findByRole("button", { name: /Catalog Health/i }));

    expect(await screen.findByRole("heading", { name: "Catalog Health" })).toBeInTheDocument();
    expect(screen.getByText("自动跟随重定向")).toBeInTheDocument();
    expect(screen.getByText("开启")).toBeInTheDocument();
  });

  it("shows create-board entry in the header and empty state", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValueOnce([]);
    const user = userEvent.setup();

    renderPage();

    expect(await screen.findByTestId("boards-header-create")).toBeInTheDocument();
    expect(screen.getByText("还没有看板。")).toBeInTheDocument();
    expect(screen.queryByLabelText("看板名称")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("boards-empty-create"));

    expect(await screen.findByLabelText("看板名称")).toBeInTheDocument();
  });

  it("disables creating new boards when the board limit is reached", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValueOnce(
      Array.from({ length: 20 }, (_, index) => ({
        id: `board-${index + 1}`,
        name: `Board ${index + 1}`,
        createdAt: `2026-03-19T04:${String(index).padStart(2, "0")}:00.000Z`
      }))
    );
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "board-1",
      name: "Board 1",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: []
    });

    renderPage();

    expect(await screen.findByTestId("boards-header-create")).toBeDisabled();
    expect(screen.getByText("看板数量已达上限，最多 20 个。")).toBeInTheDocument();
  });

  it("keeps the create form open while polling refreshes an empty board list", async () => {
    serviceMocks.fetchBoardsMock.mockResolvedValue([]);
    const user = userEvent.setup();
    let boardsPollTask: (() => Promise<void> | void) | undefined;
    const setIntervalSpy = vi
      .spyOn(window, "setInterval")
      .mockImplementation(((handler: TimerHandler) => {
        if (!boardsPollTask) {
          boardsPollTask = handler as () => Promise<void> | void;
        }

        return 1 as unknown as ReturnType<typeof window.setInterval>;
      }) as unknown as typeof window.setInterval);
    const clearIntervalSpy = vi.spyOn(window, "clearInterval").mockImplementation(() => {});

    renderPage();

    expect(await screen.findByTestId("boards-header-create")).toBeInTheDocument();
    await user.click(screen.getByTestId("boards-header-create"));

    const nameInput = await screen.findByLabelText("看板名称");
    await user.type(nameInput, "Night upgrade");
    expect(nameInput).toHaveValue("Night upgrade");

    if (!boardsPollTask) {
      throw new Error("Expected board polling task to be registered");
    }

    await boardsPollTask();

    expect(await screen.findByLabelText("看板名称")).toHaveValue("Night upgrade");

    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it("disables adding board items when the selected board already has 25 items", async () => {
    serviceMocks.fetchBoardDetailMock.mockResolvedValueOnce({
      id: "upgrade-window",
      name: "Upgrade Window",
      createdAt: "2026-03-19T04:00:00.000Z",
      items: Array.from({ length: 25 }, (_, index) => ({
        id: `board-item-${index + 1}`,
        boardId: "upgrade-window",
        createdAt: "2026-03-19T05:10:00.000Z",
        source: {
          type: "http",
          name: `Temp ${index + 1}`,
          groupName: "upgrade",
          url: `https://example.com/check-${index + 1}`,
          method: "GET",
          intervalSeconds: 60,
          timeoutMs: 2000,
          expectedStatusCodes: [200]
        },
        latestMonitorMetrics: null,
        latestMonitorResult: null,
        latestProbeResult: null
      }))
    });

    renderPage();

    expect(await screen.findByText("单个看板项目数量已达上限，最多 25 个。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加项目" })).toBeDisabled();
  });
});

function renderPage() {
  return render(
    <AppProviders>
      <AuthProvider>
        <MemoryRouter>
          <BoardsPage />
        </MemoryRouter>
      </AuthProvider>
    </AppProviders>
  );
}
