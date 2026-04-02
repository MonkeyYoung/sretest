import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { DashboardPage } from "./dashboard-page";

vi.mock("../components/latency-chart", () => ({
  LatencyChart: () => <div>Latency chart</div>,
  prepareLatencyChartMonitors: (monitors: unknown[]) => monitors
}));

const serviceMocks = vi.hoisted(() => ({
  fetchDashboardMock: vi.fn(),
  reorderBoardsMock: vi.fn(),
  resetBoardOrderMock: vi.fn()
}));

vi.mock("../services/monitors", () => ({
  fetchDashboard: serviceMocks.fetchDashboardMock
}));

vi.mock("../services/boards", () => ({
  reorderBoards: serviceMocks.reorderBoardsMock,
  resetBoardOrder: serviceMocks.resetBoardOrderMock
}));

describe("DashboardPage", () => {
  beforeEach(() => {
    serviceMocks.fetchDashboardMock.mockReset();
    serviceMocks.reorderBoardsMock.mockReset();
    serviceMocks.resetBoardOrderMock.mockReset();

    serviceMocks.fetchDashboardMock.mockResolvedValue({
      summary: {
        totalMonitors: 12,
        degradedMonitors: 3,
        averageSuccessRate: 97.5,
        averageP95LatencyMs: 280
      },
      monitors: [
        createMonitor({
          id: "failure-low",
          name: "Failure Low",
          latestStatus: "failure",
          displayStatus: "failure",
          successRate: 50,
          p95LatencyMs: 2000
        }),
        createMonitor({
          id: "warning-high",
          name: "Warning High",
          latestStatus: "success",
          displayStatus: "warning",
          successRate: 92,
          p95LatencyMs: 800
        }),
        createMonitor({
          id: "success-high",
          name: "Success High",
          latestStatus: "success",
          displayStatus: "success",
          successRate: 99,
          p95LatencyMs: 100
        }),
        ...Array.from({ length: 9 }, (_, index) =>
          createMonitor({
            id: `monitor-${index + 4}`,
            name: `Monitor ${index + 4}`,
            latestStatus: "success",
            displayStatus: "success",
            successRate: 98 - index,
            p95LatencyMs: 110 + index * 10
          })
        )
      ],
      liveBoards: createLiveBoards()
    });
  });

  it("renders an overall health card with a sixty-second countdown ring", async () => {
    renderPage();

    expect(await screen.findByText("整体健康度")).toBeInTheDocument();
    expect(screen.getByText("93.75")).toBeInTheDocument();
    expect(screen.getByText("健康")).toBeInTheDocument();
    expect(screen.getByTestId("dashboard-health-ring")).toHaveAttribute("data-status", "healthy");
    expect(screen.getByTestId("dashboard-health-ring")).toHaveAttribute("data-interval-seconds", "60");
  });

  it("removes the live board section and limits the homepage monitor list to ten rows", async () => {
    renderPage();

    expect(await screen.findByRole("columnheader", { name: "监控项" })).toBeInTheDocument();
    expect(screen.queryByText("看板名称")).not.toBeInTheDocument();
    expect(screen.queryByText("实时看板")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看更多" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "查看更多" })).toHaveAttribute("href", "/monitors");
    expect(screen.getByRole("link", { name: "Failure Low" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Monitor 12" })).not.toBeInTheDocument();
  });

  it("sorts the homepage monitor list from the table headers", async () => {
    const user = userEvent.setup();

    renderPage();

    const statusHeader = await screen.findByRole("button", { name: /状态/i });
    const successHeader = await screen.findByRole("button", { name: /成功率/i });
    const rowsBefore = getMonitorRows();
    expect(within(rowsBefore[0]).getByRole("link", { name: "Failure Low" })).toBeInTheDocument();
    expect(statusHeader.querySelector(".anticon-down")).not.toBeNull();

    await user.click(statusHeader);

    const rowsAfterFirstClick = getMonitorRows();
    expect(within(rowsAfterFirstClick[0]).getByRole("link", { name: "Success High" })).toBeInTheDocument();
    expect(statusHeader.querySelector(".anticon-up")).not.toBeNull();

    await user.click(successHeader);

    const rowsAfterSecondClick = getMonitorRows();
    const successHighIndex = rowsAfterSecondClick.findIndex((row) =>
      within(row).queryByRole("link", { name: "Success High" })
    );
    const monitorFourIndex = rowsAfterSecondClick.findIndex((row) =>
      within(row).queryByRole("link", { name: "Monitor 4" })
    );
    expect(successHighIndex).toBeGreaterThan(-1);
    expect(monitorFourIndex).toBeGreaterThan(-1);
    expect(successHighIndex).toBeLessThan(monitorFourIndex);
    expect(successHeader.querySelector(".anticon-down")).not.toBeNull();
  });

  it("renders up to four live board carousel cards plus one add card", async () => {
    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    expect(await screen.findByTestId("dashboard-live-board-board-failure")).toHaveTextContent("失败看板");
    expect(screen.getByTestId("dashboard-live-board-board-warning")).toHaveTextContent("告警看板");
    expect(screen.getByTestId("dashboard-live-board-board-unknown")).toHaveTextContent("未知看板");
    expect(screen.getByTestId("dashboard-live-board-board-success")).toHaveTextContent("成功看板");
    expect(screen.queryByText("末位看板")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "新建看板" })).toBeInTheDocument();
    expect(within(screen.getByTestId("dashboard-live-board-board-failure")).getByRole("button", { name: "全屏模式" })).toBeInTheDocument();
    expect(within(screen.getByTestId("dashboard-live-board-board-failure")).queryByText("全屏模式")).not.toBeInTheDocument();
    expect(serviceMocks.fetchDashboardMock).toHaveBeenCalledTimes(1);
  });

  it("honors manual board order when displayOrder is present", async () => {
    serviceMocks.fetchDashboardMock.mockResolvedValueOnce({
      summary: {
        totalMonitors: 12,
        degradedMonitors: 3,
        averageSuccessRate: 97.5,
        averageP95LatencyMs: 280
      },
      monitors: [
        createMonitor({
          id: "failure-low",
          name: "Failure Low",
          latestStatus: "failure",
          displayStatus: "failure",
          successRate: 50,
          p95LatencyMs: 2000
        }),
        createMonitor({
          id: "warning-high",
          name: "Warning High",
          latestStatus: "success",
          displayStatus: "warning",
          successRate: 92,
          p95LatencyMs: 800
        }),
        createMonitor({
          id: "success-high",
          name: "Success High",
          latestStatus: "success",
          displayStatus: "success",
          successRate: 99,
          p95LatencyMs: 100
        })
      ],
      liveBoards: createLiveBoards({ manual: true })
    });

    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const tiles = await screen.findAllByTestId(/dashboard-live-board-/);
    expect(within(tiles[0] as HTMLElement).getByText("成功看板")).toBeInTheDocument();
    expect(within(tiles[1] as HTMLElement).getByText("失败看板")).toBeInTheDocument();
  });

  it("shows only the add tile when there are no live boards", async () => {
    serviceMocks.fetchDashboardMock.mockResolvedValueOnce({
      summary: {
        totalMonitors: 12,
        degradedMonitors: 3,
        averageSuccessRate: 97.5,
        averageP95LatencyMs: 280
      },
      monitors: [
        createMonitor({
          id: "failure-low",
          name: "Failure Low",
          latestStatus: "failure",
          displayStatus: "failure",
          successRate: 50,
          p95LatencyMs: 2000
        })
      ],
      liveBoards: []
    });

    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "新建看板" })).toBeInTheDocument();
    expect(screen.queryByText("失败看板")).not.toBeInTheDocument();
  });

  it("persists dragged homepage live board order", async () => {
    serviceMocks.reorderBoardsMock.mockResolvedValueOnce([
      { id: "board-warning", name: "告警看板", createdAt: "2026-03-23T00:01:00.000Z", displayOrder: 0 },
      { id: "board-failure", name: "失败看板", createdAt: "2026-03-23T00:00:00.000Z", displayOrder: 1 },
      { id: "board-success", name: "成功看板", createdAt: "2026-03-23T00:02:00.000Z", displayOrder: 2 },
      { id: "board-unknown", name: "未知看板", createdAt: "2026-03-23T00:03:00.000Z", displayOrder: 3 },
      { id: "board-late", name: "末位看板", createdAt: "2026-03-23T00:04:00.000Z", displayOrder: 4 }
    ]);

    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const sourceTile = await screen.findByTestId("dashboard-live-board-board-failure");
    const targetTile = await screen.findByTestId("dashboard-live-board-board-warning");
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "board-failure")
    };
    vi.spyOn(targetTile as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 252,
      top: 0,
      left: 300,
      right: 620,
      bottom: 252,
      x: 300,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);

    await act(async () => {
      fireEvent.dragStart(sourceTile, { dataTransfer });
      fireEvent.dragOver(targetTile, { dataTransfer, clientX: 590 });
    });

    await waitFor(() => {
      expect(targetTile).toHaveClass("dashboard-live-board-tile--drop-target");
    });

    await act(async () => {
      fireEvent.drop(targetTile, { dataTransfer });
    });

    expect(serviceMocks.reorderBoardsMock).toHaveBeenCalledWith([
      "board-warning",
      "board-failure",
      "board-unknown",
      "board-success",
      "board-late"
    ]);
  });

  it("marks a homepage live board as drag source while dragging", async () => {
    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const sourceTile = await screen.findByTestId("dashboard-live-board-board-failure");
    const targetTile = await screen.findByTestId("dashboard-live-board-board-warning");
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "board-failure")
    };
    vi.spyOn(targetTile as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 252,
      top: 0,
      left: 300,
      right: 620,
      bottom: 252,
      x: 300,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);

    await act(async () => {
      fireEvent.dragStart(sourceTile, { dataTransfer });
      fireEvent.dragOver(targetTile, { dataTransfer, clientX: 590 });
    });

    expect(sourceTile).toHaveClass("dashboard-live-board-tile--drag-source");
    await waitFor(() => {
      expect(targetTile).toHaveClass("dashboard-live-board-tile--drop-target");
    });
  });

  it("does not reorder homepage live boards when dropped outside a tile", async () => {
    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const sourceTile = await screen.findByTestId("dashboard-live-board-board-failure");
    const railGrid = sourceTile.closest(".dashboard-live-board-rail__grid");
    expect(railGrid).not.toBeNull();
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "board-failure")
    };
    await act(async () => {
      fireEvent.dragStart(sourceTile, { dataTransfer });
      fireEvent.drop(railGrid as HTMLElement, { dataTransfer });
    });

    expect(serviceMocks.reorderBoardsMock).not.toHaveBeenCalled();
  });

  it("commits homepage live board reorder on drag end when a visible drop target is active", async () => {
    serviceMocks.reorderBoardsMock.mockResolvedValueOnce([
      { id: "board-warning", name: "告警看板", createdAt: "2026-03-23T00:01:00.000Z", displayOrder: 0 },
      { id: "board-failure", name: "失败看板", createdAt: "2026-03-23T00:00:00.000Z", displayOrder: 1 },
      { id: "board-success", name: "成功看板", createdAt: "2026-03-23T00:02:00.000Z", displayOrder: 2 },
      { id: "board-unknown", name: "未知看板", createdAt: "2026-03-23T00:03:00.000Z", displayOrder: 3 },
      { id: "board-late", name: "末位看板", createdAt: "2026-03-23T00:04:00.000Z", displayOrder: 4 }
    ]);

    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const sourceTile = await screen.findByTestId("dashboard-live-board-board-failure");
    const targetTile = await screen.findByTestId("dashboard-live-board-board-warning");
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "board-failure")
    };
    vi.spyOn(targetTile as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 252,
      top: 0,
      left: 300,
      right: 620,
      bottom: 252,
      x: 300,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);

    await act(async () => {
      fireEvent.dragStart(sourceTile, { dataTransfer });
      fireEvent.dragOver(targetTile, { dataTransfer, clientX: 590 });
    });

    await waitFor(() => {
      expect(targetTile).toHaveClass("dashboard-live-board-tile--drop-target");
    });

    await act(async () => {
      fireEvent.dragEnd(sourceTile, { dataTransfer });
    });

    await waitFor(() => {
      expect(serviceMocks.reorderBoardsMock).toHaveBeenCalledWith([
        "board-warning",
        "board-failure",
        "board-unknown",
        "board-success",
        "board-late"
      ]);
    });
  });

  it("commits homepage live board reorder when dropping on a new hover target before hold delay elapses", async () => {
    serviceMocks.reorderBoardsMock.mockResolvedValueOnce([
      { id: "board-warning", name: "告警看板", createdAt: "2026-03-23T00:01:00.000Z", displayOrder: 0 },
      { id: "board-success", name: "成功看板", createdAt: "2026-03-23T00:02:00.000Z", displayOrder: 1 },
      { id: "board-failure", name: "失败看板", createdAt: "2026-03-23T00:00:00.000Z", displayOrder: 2 },
      { id: "board-unknown", name: "未知看板", createdAt: "2026-03-23T00:03:00.000Z", displayOrder: 3 },
      { id: "board-late", name: "末位看板", createdAt: "2026-03-23T00:04:00.000Z", displayOrder: 4 }
    ]);

    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const sourceTile = await screen.findByTestId("dashboard-live-board-board-failure");
    const warningTile = await screen.findByTestId("dashboard-live-board-board-warning");
    const successTile = await screen.findByTestId("dashboard-live-board-board-success");
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "board-failure")
    };

    vi.spyOn(warningTile as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 252,
      top: 0,
      left: 300,
      right: 620,
      bottom: 252,
      x: 300,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);
    vi.spyOn(successTile as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 252,
      top: 0,
      left: 640,
      right: 960,
      bottom: 252,
      x: 640,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);

    await act(async () => {
      fireEvent.dragStart(sourceTile, { dataTransfer });
      fireEvent.dragOver(warningTile, { dataTransfer, clientX: 610 });
    });

    await waitFor(() => {
      expect(warningTile).toHaveClass("dashboard-live-board-tile--drop-target");
    });

    await act(async () => {
      fireEvent.dragOver(successTile, { dataTransfer, clientX: 945 });
      fireEvent.drop(successTile, { dataTransfer });
    });

    await waitFor(() => {
      expect(serviceMocks.reorderBoardsMock).toHaveBeenCalledWith([
        "board-warning",
        "board-unknown",
        "board-success",
        "board-failure",
        "board-late"
      ]);
    });
  });

  it("commits reorder when drop lands on dragged placeholder tile", async () => {
    serviceMocks.reorderBoardsMock.mockResolvedValueOnce([
      { id: "board-warning", name: "告警看板", createdAt: "2026-03-23T00:01:00.000Z", displayOrder: 0 },
      { id: "board-failure", name: "失败看板", createdAt: "2026-03-23T00:00:00.000Z", displayOrder: 1 },
      { id: "board-success", name: "成功看板", createdAt: "2026-03-23T00:02:00.000Z", displayOrder: 2 },
      { id: "board-unknown", name: "未知看板", createdAt: "2026-03-23T00:03:00.000Z", displayOrder: 3 },
      { id: "board-late", name: "末位看板", createdAt: "2026-03-23T00:04:00.000Z", displayOrder: 4 }
    ]);

    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    const sourceTile = await screen.findByTestId("dashboard-live-board-board-failure");
    const targetTile = await screen.findByTestId("dashboard-live-board-board-warning");
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData: vi.fn(),
      getData: vi.fn(() => "board-failure")
    };
    vi.spyOn(targetTile as HTMLElement, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 252,
      top: 0,
      left: 300,
      right: 620,
      bottom: 252,
      x: 300,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);

    await act(async () => {
      fireEvent.dragStart(sourceTile, { dataTransfer });
      fireEvent.dragOver(targetTile, { dataTransfer, clientX: 590 });
    });

    await waitFor(() => {
      expect(targetTile).toHaveClass("dashboard-live-board-tile--drop-target");
      expect(sourceTile).toHaveClass("dashboard-live-board-tile--placeholder");
    });

    await act(async () => {
      fireEvent.drop(sourceTile, { dataTransfer });
    });

    await waitFor(() => {
      expect(serviceMocks.reorderBoardsMock).toHaveBeenCalledWith([
        "board-warning",
        "board-failure",
        "board-unknown",
        "board-success",
        "board-late"
      ]);
    });
  });

  it("rotates board items after sixty seconds", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-03-23T00:00:30.000Z"));
      renderPage();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const failureBoard = screen.getByTestId("dashboard-live-board-board-failure");
      expect(within(failureBoard).getByText("失败看板")).toBeInTheDocument();
      expect(within(failureBoard).getByText("Failure Low")).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(60000);
        await Promise.resolve();
      });

      await act(async () => {
        vi.advanceTimersByTime(220);
        await Promise.resolve();
      });

      expect(within(failureBoard).getByText("Warning High")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps each live board card on its own rotation schedule", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-03-23T00:00:30.000Z"));
      renderPage();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const failureBoard = screen.getByTestId("dashboard-live-board-board-failure");
      const warningBoard = screen.getByTestId("dashboard-live-board-board-warning");

      expect(within(failureBoard).getByText("Failure Low")).toBeInTheDocument();
      expect(within(warningBoard).getByText("Warning High")).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(30000);
        await Promise.resolve();
      });

      await act(async () => {
        vi.advanceTimersByTime(220);
        await Promise.resolve();
      });

      expect(within(failureBoard).getByText("Warning High")).toBeInTheDocument();
      expect(within(warningBoard).getByText("Warning High")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not issue extra board detail requests for the homepage live board rail", async () => {
    renderPage();

    expect(await screen.findByText("实时看板轮播")).toBeInTheDocument();
    expect(serviceMocks.fetchDashboardMock).toHaveBeenCalledTimes(1);
  });
});

function createMonitor(overrides: Record<string, unknown>) {
  return {
    id: "catalog-api",
    type: "http",
    name: "Catalog Health",
    address: "https://example.com/catalog/health",
    groupName: "commerce",
    latestStatus: "success",
    displayStatus: "success",
    successRate: 99,
    p95LatencyMs: 210,
    averageLatencyMs: 160,
    totalChecks: 120,
    ...overrides
  };
}

function createLiveBoards({ manual = false }: { manual?: boolean } = {}) {
  return [
    {
      id: "board-failure",
      name: "失败看板",
      createdAt: "2026-03-23T00:00:00.000Z",
      displayOrder: manual ? 1 : null,
      rotationAnchorAt: "2026-03-23T00:00:00.000Z",
      totalItems: 2,
      healthyItems: 0,
      rank: 0,
      items: [
        createLiveBoardItem("item-failure-low", "Failure Low", "commerce", "https://example.com/catalog/health", "failure", "2026-03-23T00:00:00.000Z", "2026-03-23T00:00:00.000Z", 0),
        createLiveBoardItem("item-warning-high", "Warning High", "commerce", "https://example.com/catalog/health", "warning", "2026-03-23T00:00:00.000Z", "2026-03-23T00:01:00.000Z", 1)
      ]
    },
    {
      id: "board-warning",
      name: "告警看板",
      createdAt: "2026-03-23T00:01:00.000Z",
      displayOrder: manual ? 2 : null,
      rotationAnchorAt: "2026-03-23T00:00:30.000Z",
      totalItems: 2,
      healthyItems: 1,
      rank: 1,
      items: [
        createLiveBoardItem("item-warning-start", "Warning High", "commerce", "https://example.com/catalog/health", "warning", "2026-03-23T00:00:30.000Z", "2026-03-23T00:00:00.000Z", 1),
        createLiveBoardItem("item-success-high", "Success High", "commerce", "https://example.com/catalog/health", "success", "2026-03-23T00:00:30.000Z", "2026-03-23T00:01:00.000Z", 3)
      ]
    },
    {
      id: "board-success",
      name: "成功看板",
      createdAt: "2026-03-23T00:02:00.000Z",
      displayOrder: manual ? 0 : null,
      rotationAnchorAt: "2026-03-23T00:00:00.000Z",
      totalItems: 2,
      healthyItems: 2,
      rank: 3,
      items: [
        createLiveBoardItem("item-success", "Success High", "commerce", "https://example.com/catalog/health", "success", "2026-03-23T00:00:00.000Z", "2026-03-23T00:00:00.000Z", 3),
        createLiveBoardItem("item-http", "看板接口", "ops", "https://example.com/health", "success", "2026-03-23T00:00:00.000Z", "2026-03-23T00:01:00.000Z", 3, 30, 90, "http")
      ]
    },
    {
      id: "board-unknown",
      name: "未知看板",
      createdAt: "2026-03-23T00:03:00.000Z",
      displayOrder: manual ? 3 : null,
      rotationAnchorAt: "2026-03-23T00:00:00.000Z",
      totalItems: 1,
      healthyItems: 0,
      rank: 2,
      items: [
        createLiveBoardItem("item-unknown", "missing-monitor", null, null, "unknown", null, "2026-03-23T00:00:00.000Z", 2)
      ]
    },
    {
      id: "board-late",
      name: "末位看板",
      createdAt: "2026-03-22T23:59:00.000Z",
      displayOrder: manual ? 4 : null,
      rotationAnchorAt: "2026-03-23T00:00:00.000Z",
      totalItems: 1,
      healthyItems: 1,
      rank: 4,
      items: [
        createLiveBoardItem("item-last", "末位接口", "ops", "https://example.com/health", "success", "2026-03-23T00:00:00.000Z", "2026-03-23T00:00:00.000Z", 3, 30, 90, "http")
      ]
    }
  ];
}

function createLiveBoardItem(
  id: string,
  title: string,
  groupName: string | null,
  addressLine: string | null,
  status: "success" | "failure" | "warning" | "unknown",
  startedAt: string | null,
  createdAt: string,
  rank: number,
  intervalSeconds = 60,
  durationMs = 120,
  sourceKind: "monitor" | "http" | "tcp" = "monitor"
) {
  return {
    id,
    title,
    sourceKind,
    groupName,
    addressLine,
    status,
    startedAt,
    createdAt,
    intervalSeconds,
    durationMs,
    errorMessage: status === "failure" ? "Failure happened" : null,
    rank
  };
}

function renderPage() {
  return render(
    <AppProviders>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </AppProviders>
  );
}

function getMonitorRows() {
  const table = screen.getByRole("table");
  const body = table.querySelector("tbody");
  if (!body) {
    throw new Error("Expected monitor table body");
  }
  return within(body).getAllByRole("row");
}
