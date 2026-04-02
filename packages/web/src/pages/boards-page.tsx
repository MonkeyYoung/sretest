import { Alert, App, Button, Card, Descriptions, Drawer, List, Popconfirm, Spin, Tooltip } from "antd";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { FullscreenOutlined, LoadingOutlined, QuestionCircleOutlined } from "@ant-design/icons";
import { Link, useSearchParams } from "react-router-dom";
import { AppPagination } from "../components/app-pagination";
import { BoardForm } from "../components/board-form";
import { BoardItemForm } from "../components/board-item-form";
import { LiveBoardCard } from "../components/live-board-card";
import type { MonitorFormHandle } from "../components/monitor-form";
import { MAX_BOARD_NAME_LENGTH } from "../config/limits";
import { useAppPreferences } from "../context/app-provider";
import { useAuth } from "../context/auth-provider";
import { usePollingTask } from "../hooks/use-polling-task";
import { ApiError } from "../services/http";
import { showErrorToast, showSuccessToast } from "../services/toast";
import {
  addBoardItem,
  createBoard,
  deleteBoard,
  fetchBoardDetail,
  fetchBoardItemDetail,
  fetchBoards,
  fetchBoardSummaries,
  reorderBoards,
  resetBoardOrder,
  removeBoardItem,
  updateBoard
} from "../services/boards";
import { createMonitor, fetchDashboard, fetchMonitorDetail } from "../services/monitors";
import type { BoardDefinition, BoardDetail, BoardItemDetail, BoardSummary } from "../types/boards";
import type { MonitorCreateInput, MonitorDetail, MonitorSummary } from "../types/monitors";
import { moveBoard, orderedBoardIds } from "../utils/board-order";

type MonitorDetailMap = Record<string, MonitorDetail | null>;
type BoardItemDetailMap = Record<string, BoardItemDetail>;
type LiveBoardStatus = "success" | "failure" | "warning" | "unknown" | "disabled";
const LIST_REORDER_THRESHOLD_RATIO = 0.08;
const LIST_DROP_TARGET_HOLD_MS = 140;

function attachDragPreview(
  event: DragEvent<HTMLElement>,
  dragPreviewClassName: string
) {
  const source = event.currentTarget;
  source.classList.add(dragPreviewClassName);

  const preview = source.cloneNode(true) as HTMLElement;
  preview.classList.add("drag-preview-ghost", dragPreviewClassName);
  preview.style.width = `${source.getBoundingClientRect().width}px`;
  preview.style.height = `${source.getBoundingClientRect().height}px`;
  preview.style.position = "fixed";
  preview.style.top = "-9999px";
  preview.style.left = "-9999px";
  preview.style.pointerEvents = "none";
  preview.removeAttribute("data-testid");
  preview.setAttribute("aria-hidden", "true");
  document.body.appendChild(preview);
  if (typeof event.dataTransfer.setDragImage === "function") {
    event.dataTransfer.setDragImage(preview, source.clientWidth / 2, Math.min(source.clientHeight / 2, 48));
  }

  window.setTimeout(() => {
    preview.remove();
  }, 0);
}

function shouldActivateVerticalDropTarget(
  event: DragEvent<HTMLElement>,
  draggingBoardId: string | null,
  targetBoardId: string,
  orderedBoardIds: string[]
) {
  if (!draggingBoardId || draggingBoardId === targetBoardId) {
    return false;
  }

  const draggingIndex = orderedBoardIds.indexOf(draggingBoardId);
  const targetIndex = orderedBoardIds.indexOf(targetBoardId);
  if (draggingIndex === -1 || targetIndex === -1 || draggingIndex === targetIndex) {
    return false;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  const midpoint = rect.top + rect.height / 2;
  const threshold = Math.max(6, rect.height * LIST_REORDER_THRESHOLD_RATIO);

  if (draggingIndex < targetIndex) {
    return event.clientY >= midpoint + threshold;
  }

  return event.clientY <= midpoint - threshold;
}

export function BoardsPage() {
  const { t } = useAppPreferences();
  const { message } = App.useApp();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdmin = user?.role === "admin";
  const [boards, setBoards] = useState<BoardDefinition[] | null>(null);
  const [boardSummaries, setBoardSummaries] = useState<BoardSummary[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);
  const [boardDetail, setBoardDetail] = useState<BoardDetail | null>(null);
  const [boardItemDetails, setBoardItemDetails] = useState<BoardItemDetailMap>({});
  const [monitorSummaries, setMonitorSummaries] = useState<MonitorSummary[]>([]);
  const [monitorDetails, setMonitorDetails] = useState<MonitorDetailMap>({});
  const createMonitorFormRef = useRef<MonitorFormHandle>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCreatingBoard, setIsCreatingBoard] = useState(false);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [editingBoardName, setEditingBoardName] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const boardDetailRequestRef = useRef(0);
  const selectedBoardIdRef = useRef<string | null>(null);
  const [loadingBoardId, setLoadingBoardId] = useState<string | null>(null);
  const [savingInlineBoardId, setSavingInlineBoardId] = useState<string | null>(null);
  const [deletingBoardId, setDeletingBoardId] = useState<string | null>(null);
  const [removingBoardItemId, setRemovingBoardItemId] = useState<string | null>(null);
  const [draggingBoardId, setDraggingBoardId] = useState<string | null>(null);
  const [dropTargetBoardId, setDropTargetBoardId] = useState<string | null>(null);
  const draggingBoardIdRef = useRef<string | null>(null);
  const dropTargetBoardIdRef = useRef<string | null>(null);
  const dragCommittedRef = useRef(false);
  const pendingDropTargetRef = useRef<string | null>(null);
  const dropTargetTimerRef = useRef<number | null>(null);
  const [restoringBoardOrder, setRestoringBoardOrder] = useState(false);
  const boardLimitReached = boards !== null && boards.length >= 20;
  const boardItemLimitReached = (boardDetail?.items.length ?? 0) >= 25;
  const hasLoadedBoardDetailRef = useRef(false);

  useEffect(() => {
    selectedBoardIdRef.current = selectedBoardId;
  }, [selectedBoardId]);

  useEffect(() => {
    draggingBoardIdRef.current = draggingBoardId;
  }, [draggingBoardId]);

  useEffect(() => {
    dropTargetBoardIdRef.current = dropTargetBoardId;
  }, [dropTargetBoardId]);

  useEffect(() => {
    void loadBoards();
    void loadMonitorDirectory();
  }, []);

  usePollingTask(loadBoardSummaries, []);
  usePollingTask(() => {
    if (!selectedBoardId) {
      return;
    }

    return loadBoardDetail(selectedBoardId);
  }, [selectedBoardId]);

  useEffect(() => {
    if (searchParams.get("create") === "1" && isAdmin) {
      setIsCreatingBoard(true);
    }
  }, [isAdmin, searchParams]);

  useEffect(() => {
    if (!boards || boards.length === 0) {
      setSelectedBoardId(null);
      setBoardDetail(null);
      setBoardItemDetails({});
      hasLoadedBoardDetailRef.current = false;
      setEditingBoardId(null);
      setCurrentPage(1);
      return;
    }

    if (selectedBoardId && boards.some((board) => board.id === selectedBoardId)) {
      return;
    }

    const requestedBoardId = searchParams.get("boardId");
    const nextBoardId =
      requestedBoardId && boards.some((board) => board.id === requestedBoardId) ? requestedBoardId : boards[0].id;

    selectedBoardIdRef.current = nextBoardId;
    setSelectedBoardId(nextBoardId);
    setCurrentPage(1);
  }, [boards, searchParams, selectedBoardId]);

  useEffect(() => {
    if (!boards || boards.length === 0) {
      return;
    }

    const maxPage = Math.max(1, Math.ceil(boards.length / pageSize));
    if (currentPage > maxPage) {
      setCurrentPage(maxPage);
    }
  }, [boards, currentPage, pageSize]);

  useEffect(() => {
    return () => {
      if (dropTargetTimerRef.current !== null) {
        window.clearTimeout(dropTargetTimerRef.current);
      }
    };
  }, []);

  const hasManualBoardOrder = useMemo(
    () => (boards ?? []).some((board) => board.displayOrder !== null),
    [boards]
  );

  async function loadBoards() {
    try {
      const nextBoards = await fetchBoards();
      setBoards(nextBoards);
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : t("boardsCatalog"));
    }
  }

  async function persistBoardOrder(nextBoards: BoardDefinition[]) {
    const previousBoards = boards;
    setBoards(nextBoards);

    try {
      const orderedBoards = await reorderBoards(orderedBoardIds(nextBoards));
      setBoards(orderedBoards);
    } catch (value) {
      if (previousBoards) {
        setBoards(previousBoards);
      }
      showErrorToast(message, value instanceof Error ? value.message : t("boardsCatalog"));
    }
  }

  function clearPendingDropTarget() {
    pendingDropTargetRef.current = null;
    if (dropTargetTimerRef.current !== null) {
      window.clearTimeout(dropTargetTimerRef.current);
      dropTargetTimerRef.current = null;
    }
  }

  function activateDropTarget(targetBoardId: string) {
    clearPendingDropTarget();
    dropTargetBoardIdRef.current = targetBoardId;
    setDropTargetBoardId((current) => (current === targetBoardId ? current : targetBoardId));
  }

  function scheduleDropTarget(targetBoardId: string) {
    if (dropTargetBoardId === null) {
      activateDropTarget(targetBoardId);
      return;
    }

    if (dropTargetBoardId === targetBoardId || pendingDropTargetRef.current === targetBoardId) {
      return;
    }

    clearPendingDropTarget();
    pendingDropTargetRef.current = targetBoardId;
    dropTargetTimerRef.current = window.setTimeout(() => {
      pendingDropTargetRef.current = null;
      dropTargetTimerRef.current = null;
      dropTargetBoardIdRef.current = targetBoardId;
      setDropTargetBoardId(targetBoardId);
    }, LIST_DROP_TARGET_HOLD_MS);
  }

  function commitBoardDrop(activeBoardId: string | null, targetBoardId: string | null) {
    dragCommittedRef.current = true;
    clearPendingDropTarget();
    draggingBoardIdRef.current = null;
    dropTargetBoardIdRef.current = null;
    setDraggingBoardId(null);
    setDropTargetBoardId(null);
    if (!boards || !activeBoardId || !targetBoardId || activeBoardId === targetBoardId) {
      return;
    }
    const nextBoards = moveBoard(boards, activeBoardId, targetBoardId);
    if (nextBoards !== boards) {
      void persistBoardOrder(nextBoards);
    }
  }

  async function handleRestoreBoardOrder() {
    setRestoringBoardOrder(true);
    try {
      const restoredBoards = await resetBoardOrder();
      setBoards(restoredBoards);
      showSuccessToast(message, t("boardRestoreSmartOrderDone"));
    } catch (value) {
      showErrorToast(message, value instanceof Error ? value.message : t("boardsCatalog"));
    } finally {
      setRestoringBoardOrder(false);
    }
  }

  async function loadBoardSummaries() {
    try {
      const nextSummaries = await fetchBoardSummaries();
      setBoardSummaries(nextSummaries);
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : t("boardsCatalog"));
    }
  }

  async function loadBoardDetail(boardId: string) {
    const requestId = boardDetailRequestRef.current + 1;
    boardDetailRequestRef.current = requestId;

    try {
      const nextBoard = await fetchBoardDetail(boardId);
      if (boardDetailRequestRef.current !== requestId || selectedBoardIdRef.current !== boardId) {
        return;
      }
      setBoardDetail(nextBoard);
      setBoardItemDetails(Object.fromEntries(nextBoard.items.map((item) => [item.id, item])));
      hasLoadedBoardDetailRef.current = true;
      setLoadingBoardId((current) => (current === boardId ? null : current));
      setError(null);
    } catch (value) {
      if (boardDetailRequestRef.current !== requestId || selectedBoardIdRef.current !== boardId) {
        return;
      }
      setLoadingBoardId((current) => (current === boardId ? null : current));
      setError(value instanceof Error ? value.message : t("boardDetail"));
    }
  }

  async function loadMonitorDirectory() {
    try {
      const nextDashboard = await fetchDashboard();
      setMonitorSummaries(nextDashboard.monitors);
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : t("monitors"));
    }
  }

  const selectedBoard = useMemo(
    () => boards?.find((board) => board.id === selectedBoardId) ?? null,
    [boards, selectedBoardId]
  );

  const previewBoards = useMemo(() => {
    if (!boards) {
      return [];
    }

    if (draggingBoardId && dropTargetBoardId) {
      return moveBoard(boards, draggingBoardId, dropTargetBoardId);
    }

    return boards;
  }, [boards, dropTargetBoardId, draggingBoardId]);

  const boardOrderIndexMap = useMemo(
    () => new Map((boards ?? []).map((board, index) => [board.id, index] as const)),
    [boards]
  );
  const previewBoardIndexMap = useMemo(
    () => new Map(previewBoards.map((board, index) => [board.id, index] as const)),
    [previewBoards]
  );

  const pagedBoards = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return previewBoards.slice(start, start + pageSize);
  }, [currentPage, pageSize, previewBoards]);

  const liveItems = useMemo(() => {
    if (!boardDetail) {
      return [];
    }

    return boardDetail.items.map((item) => {
      const currentBoardItem = boardItemDetails[item.id] ?? item;
      if (item.source.type === "monitor") {
        const monitorId = item.source.monitorId;
        const monitor = monitorDetails[monitorId] ?? currentBoardItem.monitorSnapshot ?? undefined;
        const latestResult = monitor?.recentResults[0] ?? null;
        const isMissingMonitor = monitorDetails[monitorId] === null || currentBoardItem.monitorSnapshot === null;
        const isDisabledMonitor = Boolean(monitor && !monitor.enabled);

        return {
          id: item.id,
          title: monitor?.name ?? (isMissingMonitor ? t("deletedMonitorTitle") : isDisabledMonitor ? t("disabledMonitorTitle") : monitorId),
          subtitle: monitor
            ? isDisabledMonitor
              ? t("disabledMonitorSubtitle")
              : `${t("monitor")} · ${monitor.groupName}`
            : isMissingMonitor
              ? t("deletedMonitorSubtitle")
              : `${t("monitor")} ${monitorId}`,
          addressLine: monitor?.address ?? null,
          status: (monitor?.metrics.displayStatus ?? monitor?.metrics.latestStatus ?? "unknown") as LiveBoardStatus,
          startedAt: latestResult?.startedAt ?? null,
          durationMs: latestResult?.durationMs ?? null,
          intervalSeconds: monitor?.intervalSeconds ?? 0,
          metrics: monitor
            ? {
                successRate: monitor.metrics.successRate,
                averageLatencyMs: monitor.metrics.averageLatencyMs,
                p95LatencyMs: monitor.metrics.p95LatencyMs
              }
            : undefined,
          errorMessage: latestResult?.errorMessage ?? (isMissingMonitor ? t("deletedMonitorError") : isDisabledMonitor ? t("disabledMonitorError") : null),
          onRefreshDue: isDisabledMonitor ? undefined : () => refreshMonitorItem(monitorId),
          onClick: (): void => {
            void handleOpenItemDetail(item.id, "monitor");
          }
        };
      }

      const latestResult = currentBoardItem.latestProbeResult;
      const boardSource = currentBoardItem.source;
      if (boardSource.type === "http") {
        return {
          id: currentBoardItem.id,
          title: boardSource.name,
          subtitle: `${t("monitorTypeHttp")} · ${boardSource.groupName}`,
          addressLine: boardSource.url,
          status: (currentBoardItem.probeMetrics?.displayStatus ?? currentBoardItem.probeMetrics?.latestStatus ?? latestResult?.status ?? "unknown") as LiveBoardStatus,
          startedAt: latestResult?.startedAt ?? null,
          durationMs: latestResult?.durationMs ?? null,
          intervalSeconds: boardSource.intervalSeconds,
          errorMessage: latestResult?.errorMessage ?? null,
          onRefreshDue: () => refreshBoardItem(currentBoardItem.id),
          onClick: (): void => {
            void handleOpenItemDetail(currentBoardItem.id, "board");
          }
        };
      }

      if (boardSource.type !== "tcp") {
      return {
        id: currentBoardItem.id,
        title: currentBoardItem.id,
        subtitle: t("boardStatusUnknown"),
        addressLine: null,
        status: "unknown" as LiveBoardStatus,
          startedAt: null,
          durationMs: null,
          intervalSeconds: 0,
          errorMessage: null
        };
      }

      return {
        id: currentBoardItem.id,
        title: boardSource.name,
        subtitle: `${t("monitorTypeTcp")} · ${boardSource.groupName}`,
        addressLine: `${boardSource.host}:${boardSource.port}`,
        status: (currentBoardItem.probeMetrics?.displayStatus ?? currentBoardItem.probeMetrics?.latestStatus ?? latestResult?.status ?? "unknown") as LiveBoardStatus,
        startedAt: latestResult?.startedAt ?? null,
        durationMs: latestResult?.durationMs ?? null,
        intervalSeconds: boardSource.intervalSeconds,
        errorMessage: latestResult?.errorMessage ?? null,
        onRefreshDue: () => refreshBoardItem(currentBoardItem.id),
        onClick: () => void handleOpenItemDetail(currentBoardItem.id, "board")
      };
    }).sort((left, right) => statusRank(left.status) - statusRank(right.status) || left.title.localeCompare(right.title));
  }, [boardDetail, boardItemDetails, monitorDetails]);

  const selectedBoardItem = selectedItemId
    ? boardItemDetails[selectedItemId] ?? boardDetail?.items.find((item) => item.id === selectedItemId) ?? null
    : null;
  const selectedMonitorDetail =
    selectedBoardItem?.source.type === "monitor"
      ? monitorDetails[selectedBoardItem.source.monitorId] ??
        createMonitorDetailFromSnapshot(selectedBoardItem.monitorSnapshot ?? null)
      : null;
  const selectedBoardSource =
    selectedBoardItem && selectedBoardItem.source.type !== "monitor" ? selectedBoardItem.source : null;
  const recentBoardResults =
    selectedBoardItem?.source.type === "monitor" ? [] : (selectedBoardItem?.recentProbeResults ?? []);
  const selectedDetailTitle =
    selectedMonitorDetail?.name ??
    (selectedBoardItem?.source.type === "monitor" ? null : selectedBoardItem?.source.name) ??
    "";

  const boardStats = useMemo(() => {
    const stats = new Map<string, { total: number; healthy: number }>();

    for (const board of boards ?? []) {
      const summary = boardSummaries.find((item) => item.id === board.id);
      stats.set(board.id, {
        total: summary?.totalItems ?? 0,
        healthy: summary?.healthyItems ?? 0
      });
    }

    return stats;
  }, [boardSummaries, boards]);

  async function refreshBoardItem(itemId: string) {
    if (!selectedBoardId) {
      return;
    }

    try {
      const nextItem = await fetchBoardItemDetail(selectedBoardId, itemId);
      setBoardItemDetails((current) => ({
        ...current,
        [itemId]: nextItem
      }));
    } catch (value) {
      setError(value instanceof Error ? value.message : t("boardDetail"));
    }
  }

  async function refreshMonitorItem(monitorId: string) {
    try {
      const detail = await fetchMonitorDetail(monitorId);
      setMonitorDetails((current) => ({
        ...current,
        [monitorId]: detail
      }));
    } catch (value) {
      if (value instanceof ApiError && value.status === 404) {
        setMonitorDetails((current) => ({
          ...current,
          [monitorId]: null
        }));
        return;
      }

      setError(value instanceof Error ? value.message : t("monitors"));
    }
  }

  async function handleSaveBoard(payload: { name: string }) {
    try {
      if (editingBoardId) {
        const updatedBoard = await updateBoard(editingBoardId, payload);
        setBoards((current) =>
          current ? current.map((board) => (board.id === updatedBoard.id ? updatedBoard : board)) : current
        );
        setEditingBoardId(null);
        setEditingBoardName("");
        setSelectedBoardId(updatedBoard.id);
        setSearchParams({ boardId: updatedBoard.id });
        await loadBoardDetail(updatedBoard.id);
        showSuccessToast(message, t("boardUpdated"));
        return;
      }

      const nextBoard = await createBoard(payload);
      setBoards((current) => {
        const nextBoards = current ? [...current.filter((board) => board.id !== nextBoard.id), nextBoard] : [nextBoard];
        return nextBoards;
      });
      setIsCreatingBoard(false);
      setSelectedBoardId(nextBoard.id);
      setSearchParams({ boardId: nextBoard.id });
      await Promise.all([loadBoardDetail(nextBoard.id), loadBoardSummaries()]);
      setError(null);
      showSuccessToast(message, t("boardCreated"));
    } catch (value) {
      setError(value instanceof ApiError ? value.message : value instanceof Error ? value.message : t("boardCreate"));
    }
  }

  async function handleAddBoardItem(payload: Parameters<typeof addBoardItem>[1]) {
    if (!selectedBoardId) {
      return;
    }

    try {
      await addBoardItem(selectedBoardId, payload);
      await Promise.all([loadBoardDetail(selectedBoardId), loadBoardSummaries()]);
      setError(null);
      showSuccessToast(message, t("boardItemAdded"));
    } catch (value) {
      setError(value instanceof ApiError ? value.message : value instanceof Error ? value.message : t("addBoardItem"));
    }
  }

  async function handleCreateBoardMonitor(values: MonitorCreateInput) {
    if (!selectedBoardId) {
      return;
    }

    try {
      const normalizedValues =
        values.type === "http"
          ? {
              ...values,
              expectedStatusCodes: values.expectedStatusCodes.map((value) => Number(value))
            }
          : values;
      const createdMonitor = await createMonitor(normalizedValues);
      await addBoardItem(selectedBoardId, {
        source: {
          type: "monitor",
          monitorId: createdMonitor.id
        }
      });
      await Promise.all([loadBoardDetail(selectedBoardId), loadMonitorDirectory(), loadBoardSummaries()]);
      createMonitorFormRef.current?.reset();
      setError(null);
      showSuccessToast(message, t("boardItemAdded"));
    } catch (value) {
      if (value instanceof ApiError && value.status === 409) {
        if (value.message === "Monitor name already exists") {
          setError(null);
          showErrorToast(message, t("monitorNameExists"));
          createMonitorFormRef.current?.focusName();
          return;
        }

        setError(value.message);
        return;
      }

      setError(value instanceof ApiError ? value.message : value instanceof Error ? value.message : t("addBoardItem"));
    }
  }

  async function handleDeleteBoard(boardId: string) {
    setDeletingBoardId(boardId);
    try {
      await deleteBoard(boardId);
      showSuccessToast(message, t("boardDeleted"));
      setBoards((current) => current?.filter((board) => board.id !== boardId) ?? []);
      void loadBoardSummaries();
      if (selectedBoardId === boardId) {
        setSelectedBoardId(null);
        setBoardDetail(null);
        setSearchParams({});
      }
      setIsCreatingBoard(false);
      setEditingBoardId(null);
      setEditingBoardName("");
    } finally {
      setDeletingBoardId((current) => (current === boardId ? null : current));
    }
  }

  async function handleDeleteBoardItem(itemId: string) {
    if (!selectedBoardId) {
      return;
    }

    setRemovingBoardItemId(itemId);
    try {
      await removeBoardItem(selectedBoardId, itemId);
      await Promise.all([loadBoardDetail(selectedBoardId), loadBoardSummaries()]);
      showSuccessToast(message, t("boardItemRemoved"));
    } finally {
      setRemovingBoardItemId((current) => (current === itemId ? null : current));
    }
  }

  if (error) {
    return <Alert message={error} type="error" />;
  }

  const needsDetailLoad = Boolean(boards && boards.length > 0 && !hasLoadedBoardDetailRef.current && !boardDetail);

  if (!boards || needsDetailLoad) {
    return <Spin size="large" />;
  }

  return (
    <div className="boards-page space-y-6">
      <div className="flex flex-wrap items-start justify-end gap-3">
        <Button
          className="board-create-trigger"
          data-testid="boards-header-create"
          disabled={!isAdmin || boardLimitReached}
          title={!isAdmin ? t("boardViewerHint") : boardLimitReached ? t("boardLimitReached") : undefined}
          type="primary"
          onClick={() => setIsCreatingBoard(true)}
        >
          {t("boardCreate")}
        </Button>
      </div>

      <div className="boards-page__layout">
        <div className="boards-page__sidebar space-y-4">
          {isAdmin && isCreatingBoard ? (
          <BoardForm
              disabled={boardLimitReached}
              mode="create"
              onCancel={() => {
                setIsCreatingBoard(false);
                setSearchParams(selectedBoardId ? { boardId: selectedBoardId } : {});
              }}
              onSubmit={handleSaveBoard}
            />
          ) : null}
          <Card className="surface-card">
            <div className="boards-list__header">
              <div className="boards-list__title">
                <div className="page-eyebrow !mb-0">{t("boardsCatalog")}</div>
                <Tooltip title={t("boardDragHint")} placement="top">
                  <Button
                    aria-label={t("boardDragHint")}
                    className="board-drag-hint"
                    icon={<QuestionCircleOutlined />}
                    size="small"
                    type="text"
                  />
                </Tooltip>
              </div>
              {hasManualBoardOrder ? (
                <Button
                  className="boards-list__restore-order"
                  loading={restoringBoardOrder}
                  size="small"
                  type="text"
                  onClick={() => void handleRestoreBoardOrder()}
                >
                  {t("boardRestoreSmartOrder")}
                </Button>
              ) : null}
            </div>
            {boardLimitReached ? <p className="page-description">{t("boardLimitReached")}</p> : null}
            {boards.length === 0 ? (
              <div className="space-y-3">
                <p className="page-description !mb-0">{t("boardEmpty")}</p>
                <Button
                  className="board-empty-trigger"
                  data-testid="boards-empty-create"
                  disabled={!isAdmin || boardLimitReached}
                  title={!isAdmin ? t("boardViewerHint") : boardLimitReached ? t("boardLimitReached") : undefined}
                  type="primary"
                  onClick={() => setIsCreatingBoard(true)}
                >
                  {t("boardCreate")}
                </Button>
                {!isAdmin ? (
                  <p className="page-description !mb-0">{t("boardViewerHint")}</p>
                ) : null}
              </div>
            ) : (
              <div
                className="boards-list"
                onDragOver={(event) => {
                  if (draggingBoardId) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  commitBoardDrop(draggingBoardId ?? event.dataTransfer.getData("text/plain"), dropTargetBoardId);
                }}
              >
                {pagedBoards.map((board) => {
                  const stats = boardStats.get(board.id) ?? { total: 0, healthy: 0 };

                  return (
                  <div
                    key={board.id}
                    className={`boards-list__item boards-list__item--resource ${
                      board.id === selectedBoardId ? "boards-list__item--active" : ""
                    } ${draggingBoardId === board.id ? "boards-list__item--dragging" : ""
                    } ${
                      draggingBoardId &&
                      draggingBoardId !== board.id &&
                      boardOrderIndexMap.get(board.id) !== previewBoardIndexMap.get(board.id)
                        ? "boards-list__item--shifting"
                        : ""
                    } ${draggingBoardId === board.id ? "boards-list__item--placeholder-shell" : ""} ${
                      dropTargetBoardId === board.id && draggingBoardId !== board.id
                        ? "boards-list__item--drop-target"
                        : ""
                    }`}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", board.id);
                      attachDragPreview(event, "boards-list__item--drag-source");
                      dragCommittedRef.current = false;
                      clearPendingDropTarget();
                      draggingBoardIdRef.current = board.id;
                      dropTargetBoardIdRef.current = null;
                      setDraggingBoardId(board.id);
                      setDropTargetBoardId(null);
                    }}
                    onDragEnd={(event) => {
                      event.currentTarget.classList.remove("boards-list__item--drag-source");
                      const activeBoardId = board.id;
                      const targetBoardId = dropTargetBoardIdRef.current;
                      if (!dragCommittedRef.current && activeBoardId && targetBoardId && activeBoardId !== targetBoardId) {
                        commitBoardDrop(activeBoardId, targetBoardId);
                        return;
                      }
                      dragCommittedRef.current = false;
                      clearPendingDropTarget();
                      draggingBoardIdRef.current = null;
                      dropTargetBoardIdRef.current = null;
                      setDraggingBoardId(null);
                      setDropTargetBoardId(null);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      const activeBoardId = draggingBoardId ?? event.dataTransfer.getData("text/plain");
                      if (activeBoardId && !dropTargetBoardId && activeBoardId !== board.id) {
                        activateDropTarget(board.id);
                        return;
                      }
                      if (
                        activeBoardId &&
                        shouldActivateVerticalDropTarget(
                          event,
                          activeBoardId,
                          board.id,
                          previewBoards.map((item) => item.id)
                        )
                      ) {
                        scheduleDropTarget(board.id);
                      }
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      commitBoardDrop(draggingBoardId ?? event.dataTransfer.getData("text/plain"), dropTargetBoardId);
                    }}
                  >
                    {draggingBoardId !== board.id ? (
                      <>
                        <button
                          className="boards-list__select"
                          onClick={() => {
                            if (board.id === selectedBoardId && loadingBoardId !== board.id) {
                              return;
                            }
                            setIsCreatingBoard(false);
                            setEditingBoardId(null);
                            selectedBoardIdRef.current = board.id;
                            setSelectedBoardId(board.id);
                            setLoadingBoardId(board.id);
                            setSearchParams({ boardId: board.id });
                            void loadBoardDetail(board.id);
                          }}
                          type="button"
                        >
                          <div className="boards-list__summary" data-testid={`boards-list-summary-${board.id}`}>
                            <span className="boards-list__name" title={board.name}>
                              {board.name}
                            </span>
                          </div>
                          <div className="boards-list__stats">
                            <span
                              aria-hidden={loadingBoardId !== board.id}
                              className={`boards-list__loading-slot ${
                                loadingBoardId === board.id ? "boards-list__loading-slot--active" : ""
                              }`}
                              title={loadingBoardId === board.id ? t("refreshing") : undefined}
                            >
                              <LoadingOutlined className="boards-list__loading" />
                            </span>
                            <span className="boards-list__stat">
                              {t("boardHealthyCount")} {stats.healthy} / {stats.total}
                            </span>
                          </div>
                        </button>
                        <div className="boards-list__actions" data-testid={`boards-list-actions-${board.id}`}>
                          <Link
                            aria-label={t("boardLiveAction")}
                            className="boards-list__live-link"
                            title={t("boardLiveAction")}
                            to={`/boards/${board.id}/live?from=boards`}
                          >
                            <FullscreenOutlined />
                          </Link>
                        </div>
                      </>
                    ) : null}
                  </div>
                  );
                })}
                {boards.length > pageSize ? (
                  <AppPagination
                    align="end"
                    className="boards-list__pagination"
                    current={currentPage}
                    pageSize={pageSize}
                    total={boards.length}
                    onChange={(page, nextPageSize) => {
                      setCurrentPage(page);
                      if (nextPageSize !== pageSize) {
                        setPageSize(nextPageSize);
                      }
                    }}
                  />
                ) : null}
              </div>
            )}
          </Card>
        </div>

        <div className="boards-page__content space-y-4">
          <Card className="surface-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="boards-detail__summary">
                <div className="page-eyebrow">{t("boardDetail")}</div>
                {isAdmin && selectedBoard && editingBoardId === selectedBoard.id ? (
                  <div className="boards-detail__inline-edit">
                    {/* Keep inline edit responsive on slow networks by attaching loading to the save action itself. */}
                    <input
                      aria-label={t("boardName")}
                      className="board-field-input boards-detail__inline-input"
                      disabled={savingInlineBoardId === selectedBoard.id}
                      maxLength={MAX_BOARD_NAME_LENGTH}
                      title={t("validationBoardNameMax")}
                      value={editingBoardName}
                      onChange={(event) => setEditingBoardName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          const nextName = editingBoardName.trim();
                          if (!nextName) {
                            return;
                          }

                          setSavingInlineBoardId(selectedBoard.id);
                          void handleSaveBoard({ name: nextName }).finally(() => {
                            setSavingInlineBoardId((current) =>
                              current === selectedBoard.id ? null : current
                            );
                          });
                        }

                        if (event.key === "Escape") {
                          if (savingInlineBoardId === selectedBoard.id) {
                            return;
                          }
                          setEditingBoardId(null);
                          setEditingBoardName("");
                        }
                      }}
                      placeholder={t("boardExampleWindow")}
                      type="text"
                    />
                    <div className="boards-detail__inline-actions">
                      <Button
                        data-testid="board-inline-save"
                        loading={savingInlineBoardId === selectedBoard.id}
                        onClick={() => {
                          const nextName = editingBoardName.trim();
                          if (!nextName) {
                            return;
                          }

                          setSavingInlineBoardId(selectedBoard.id);
                          void handleSaveBoard({ name: nextName }).finally(() => {
                            setSavingInlineBoardId((current) =>
                              current === selectedBoard.id ? null : current
                            );
                          });
                        }}
                        size="small"
                        type="primary"
                      >
                        {t("save")}
                      </Button>
                      <Button
                        data-testid="board-inline-cancel"
                        disabled={savingInlineBoardId === selectedBoard.id}
                        onClick={() => {
                          setEditingBoardId(null);
                          setEditingBoardName("");
                        }}
                        size="small"
                        type="default"
                      >
                        {t("cancel")}
                      </Button>
                    </div>
                  </div>
                ) : isAdmin && selectedBoard ? (
                  <button
                    className="boards-detail__title-button"
                    data-testid="board-detail-title-button"
                    onClick={() => {
                      setIsCreatingBoard(false);
                      setEditingBoardId(selectedBoard.id);
                      setEditingBoardName(selectedBoard.name);
                    }}
                    type="button"
                  >
                    <h2 className="page-title boards-detail__title text-lg font-semibold" title={selectedBoard.name}>
                      {selectedBoard.name}
                    </h2>
                  </button>
                ) : (
                  <h2
                    className="page-title boards-detail__title text-lg font-semibold"
                    title={selectedBoard?.name ?? t("noBoardSelected")}
                  >
                    {selectedBoard?.name ?? t("noBoardSelected")}
                  </h2>
                )}
                {!(isAdmin && selectedBoard && editingBoardId === selectedBoard.id) ? (
                  <p className="page-description">
                    {boardDetail?.items.length ?? 0}{" "}
                    {(boardDetail?.items.length ?? 0) === 1 ? t("boardItemsAttachedOne") : t("boardItemsAttachedMany")}
                    {selectedBoard ? (
                      <>
                        <span className="boards-detail__meta-separator">·</span>
                        {t("boardStartedAt")} {new Date(selectedBoard.createdAt).toLocaleString()}
                      </>
                    ) : null}
                  </p>
                ) : null}
              </div>
              <div className="boards-detail__actions">
                {isAdmin && selectedBoard ? (
                  <Popconfirm
                    title={t("delete")}
                    description={selectedBoard.name}
                    okText={t("delete")}
                    cancelText={t("cancel")}
                    okButtonProps={{ loading: deletingBoardId === selectedBoard.id }}
                    cancelButtonProps={{ disabled: deletingBoardId === selectedBoard.id }}
                    onConfirm={() => void handleDeleteBoard(selectedBoard.id)}
                  >
                    <Button
                      className="action-button action-button--delete"
                      disabled={deletingBoardId === selectedBoard.id}
                      size="small"
                      type="text"
                    >
                      {t("delete")}
                    </Button>
                  </Popconfirm>
                ) : null}
              </div>
            </div>
          </Card>

        {isAdmin && boardDetail ? (
            <BoardItemForm
              disabled={boardItemLimitReached}
              disabledReason={t("boardItemLimitReached")}
              loading={false}
              monitors={monitorSummaries}
              monitorFormRef={createMonitorFormRef}
              onCreateMonitor={handleCreateBoardMonitor}
              onSubmit={handleAddBoardItem}
            />
          ) : null}

          {liveItems.length === 0 ? (
            <Card className="surface-card">
              <p className="page-description mb-0">{t("boardNoItems")}</p>
            </Card>
          ) : (
            <div className="live-board-grid">
              {liveItems.map((item) => (
                <LiveBoardCard
                  addressLine={item.addressLine}
                  action={
                    isAdmin ? (
                      <Button
                        className="boards-detail__remove-button"
                        loading={removingBoardItemId === item.id}
                        size="small"
                        type="text"
                        onClick={() => void handleDeleteBoardItem(item.id)}
                      >
                        {t("boardRemove")}
                      </Button>
                    ) : null
                  }
                  key={item.id}
                  durationMs={item.durationMs}
                  errorMessage={item.errorMessage}
                  intervalSeconds={item.intervalSeconds}
                  metrics={item.metrics}
                  onRefreshDue={item.onRefreshDue}
                  onClick={item.onClick}
                  startedAt={item.startedAt}
                  status={item.status}
                  subtitle={item.subtitle}
                  title={item.title}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <Drawer
        className="live-board-screen__drawer"
        open={Boolean(selectedItemId)}
        title={selectedDetailTitle}
        width={440}
        onClose={() => setSelectedItemId(null)}
      >
        {selectedMonitorDetail ? (
          <div className="space-y-4">
            <Descriptions
              column={1}
              items={[
                {
                  key: "status",
                  label: t("latestStatus"),
                  children: renderStatusLabel(
                    selectedMonitorDetail.metrics.displayStatus ?? selectedMonitorDetail.metrics.latestStatus,
                    t
                  )
                },
                {
                  key: "enabled",
                  label: t("status"),
                  children: selectedMonitorDetail.enabled ? t("toggleEnabled") : t("monitorStatusDisabled")
                },
                { key: "address", label: t("address"), children: selectedMonitorDetail.address },
                { key: "interval", label: t("interval"), children: `${selectedMonitorDetail.intervalSeconds}s` },
                { key: "timeout", label: t("timeout"), children: `${selectedMonitorDetail.timeoutMs} ms` },
                {
                  key: "followRedirects",
                  label: t("formFollowRedirects"),
                  children: selectedMonitorDetail.followRedirects ? t("toggleEnabled") : t("toggleDisabled")
                }
              ]}
            />
            <List
              dataSource={selectedMonitorDetail.recentResults}
              renderItem={(item) => (
                <List.Item>
                  <div className="live-board-history-item">
                    <div className="live-board-history-item__time">
                      {t("probeTime")}: {new Date(item.startedAt).toLocaleString()}
                    </div>
                    <div className="live-board-history-item__meta">
                      <span>{item.durationMs} ms</span>
                      <span>{item.errorMessage ?? `HTTP ${item.statusCode ?? "-"}`}</span>
                    </div>
                  </div>
                </List.Item>
              )}
            />
          </div>
        ) : selectedBoardItem && selectedBoardSource ? (
          <div className="space-y-4">
            <Descriptions
              column={1}
              items={[
                {
                  key: "status",
                  label: t("latestStatus"),
                  children: renderStatusLabel(
                    selectedBoardItem.probeMetrics?.displayStatus ??
                      selectedBoardItem.probeMetrics?.latestStatus ??
                      selectedBoardItem.latestProbeResult?.status ??
                      "unknown",
                    t
                  )
                },
                {
                  key: "address",
                  label: t("address"),
                  children:
                    selectedBoardSource.type === "http"
                      ? selectedBoardSource.url
                      : `${selectedBoardSource.host}:${selectedBoardSource.port}`
                },
                { key: "interval", label: t("interval"), children: `${selectedBoardSource.intervalSeconds}s` },
                { key: "timeout", label: t("timeout"), children: `${selectedBoardSource.timeoutMs} ms` },
                ...(selectedBoardSource.type === "http"
                  ? [
                      {
                        key: "followRedirects",
                        label: t("formFollowRedirects"),
                        children: selectedBoardSource.followRedirects ? t("toggleEnabled") : t("toggleDisabled")
                      }
                    ]
                  : [])
              ]}
            />
            <List
              dataSource={recentBoardResults}
              renderItem={(item) => (
                <List.Item>
                  <div className="live-board-history-item">
                    <div className="live-board-history-item__time">
                      {t("probeTime")}: {new Date(item.startedAt).toLocaleString()}
                    </div>
                    <div className="live-board-history-item__meta">
                      <span>{item.durationMs} ms</span>
                      <span>{item.errorMessage ?? `HTTP ${item.statusCode ?? "-"}`}</span>
                    </div>
                  </div>
                </List.Item>
              )}
            />
          </div>
        ) : null}
      </Drawer>
    </div>
  );

  async function handleOpenItemDetail(itemId: string, sourceType: "monitor" | "board") {
    if (!boardDetail) {
      return;
    }

    setSelectedItemId(itemId);
    const currentItem = boardDetail.items.find((item) => item.id === itemId);
    if (!currentItem) {
      return;
    }

    if (sourceType === "monitor" && currentItem.source.type === "monitor") {
      const monitorId = currentItem.source.monitorId;
      if (monitorDetails[monitorId] !== undefined || currentItem.monitorSnapshot) {
        return;
      }
      const detail = await fetchMonitorDetail(monitorId);
      setMonitorDetails((current) => ({
        ...current,
        [monitorId]: detail
      }));
      return;
    }

    if (!selectedBoardId) {
      return;
    }

    const nextItem = await fetchBoardItemDetail(selectedBoardId, itemId);
    setBoardItemDetails((current) => ({
      ...current,
      [itemId]: nextItem
    }));
  }
}

function statusRank(status: LiveBoardStatus) {
  if (status === "failure") {
    return 0;
  }

  if (status === "warning") {
    return 1;
  }

  if (status === "success") {
    return 2;
  }

  return 3;
}

function renderStatusLabel(status: LiveBoardStatus, t: ReturnType<typeof useAppPreferences>["t"]) {
  switch (status) {
    case "success":
      return t("boardStatusSuccess");
    case "warning":
      return t("boardStatusWarning");
    case "failure":
      return t("boardStatusFailure");
    case "disabled":
      return t("monitorStatusDisabled");
    default:
      return t("boardStatusUnknown");
  }
}

function createMonitorDetailFromSnapshot(snapshot: BoardItemDetail["monitorSnapshot"] | null): MonitorDetail | null {
  if (!snapshot) {
    return null;
  }

  return {
    ...snapshot,
    type: snapshot.type,
    recentResultsPage: {
      page: 1,
      pageSize: snapshot.recentResults.length,
      total: snapshot.recentResults.length
    }
  };
}
