import { FullscreenOutlined, QuestionCircleOutlined } from "@ant-design/icons";
import { App, Button, Card, Tooltip } from "antd";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAppPreferences, type TranslationKey } from "../context/app-provider";
import { reorderBoards, resetBoardOrder } from "../services/boards";
import { showErrorToast, showSuccessToast } from "../services/toast";
import type { BoardDefinition } from "../types/boards";
import type { DashboardLiveBoard as DashboardBoardCard } from "../types/monitors";
import { moveBoard, orderedBoardIds } from "../utils/board-order";
import { LiveBoardRing } from "./live-board-ring";

type LiveBoardStatus = "success" | "failure" | "warning" | "unknown" | "disabled";

type Props = {
  boards: DashboardBoardCard[];
};

const MAX_REAL_BOARD_CARDS = 4;
const ROTATE_INTERVAL_MS = 60000;
const FADE_OUT_MS = 160;
const FADE_IN_MS = 220;
const RAIL_REORDER_THRESHOLD_RATIO = 0.08;
const RAIL_DROP_TARGET_HOLD_MS = 140;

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
    event.dataTransfer.setDragImage(preview, source.clientWidth / 2, Math.min(source.clientHeight / 2, 72));
  }

  window.setTimeout(() => {
    preview.remove();
  }, 0);
}

function shouldActivateHorizontalDropTarget(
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
  const midpoint = rect.left + rect.width / 2;
  const threshold = Math.max(10, rect.width * RAIL_REORDER_THRESHOLD_RATIO);

  if (draggingIndex < targetIndex) {
    return event.clientX >= midpoint + threshold;
  }

  return event.clientX <= midpoint - threshold;
}

export function DashboardLiveBoardRail({ boards: sourceBoards }: Props) {
  const { t } = useAppPreferences();
  const { message } = App.useApp();
  const [boards, setBoards] = useState<DashboardBoardCard[]>(() => sortDashboardBoards(sourceBoards));
  const [draggingBoardId, setDraggingBoardId] = useState<string | null>(null);
  const [dropTargetBoardId, setDropTargetBoardId] = useState<string | null>(null);
  const draggingBoardIdRef = useRef<string | null>(null);
  const dropTargetBoardIdRef = useRef<string | null>(null);
  const dragCommittedRef = useRef(false);
  const pendingDropTargetRef = useRef<string | null>(null);
  const dropTargetTimerRef = useRef<number | null>(null);
  const [restoringBoardOrder, setRestoringBoardOrder] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (draggingBoardIdRef.current) {
      return;
    }

    setBoards((current) => syncDashboardBoards(current, sourceBoards));
  }, [sourceBoards]);

  const hasBoards = boards.length > 0;
  const previewBoards = useMemo(() => {
    if (draggingBoardId && dropTargetBoardId) {
      return moveBoard(boards, draggingBoardId, dropTargetBoardId);
    }

    return boards;
  }, [boards, dropTargetBoardId, draggingBoardId]);
  const boardOrderIndexMap = useMemo(
    () => new Map(boards.map((board, index) => [board.id, index] as const)),
    [boards]
  );
  const previewBoardIndexMap = useMemo(
    () => new Map(previewBoards.map((board, index) => [board.id, index] as const)),
    [previewBoards]
  );
  const visibleBoards = useMemo(
    () => previewBoards.slice(0, MAX_REAL_BOARD_CARDS),
    [previewBoards]
  );
  const hasManualBoardOrder = useMemo(
    () => boards.some((board) => board.displayOrder !== null),
    [boards]
  );

  useEffect(() => {
    return () => {
      if (dropTargetTimerRef.current !== null) {
        window.clearTimeout(dropTargetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    draggingBoardIdRef.current = draggingBoardId;
  }, [draggingBoardId]);

  useEffect(() => {
    dropTargetBoardIdRef.current = dropTargetBoardId;
  }, [dropTargetBoardId]);

  async function persistBoardOrder(nextBoards: DashboardBoardCard[]) {
    const previousBoards = boards;
    setBoards(nextBoards);

    try {
      const reorderedDefinitions = await reorderBoards(orderedBoardIds(nextBoards));
      const detailMap = new Map(nextBoards.map((board) => [board.id, board] as const));
      setBoards(
        reorderedDefinitions.map((definition) => {
          const currentBoard = detailMap.get(definition.id);
          return currentBoard
            ? { ...currentBoard, displayOrder: definition.displayOrder }
            : currentBoard;
        }).filter((board): board is DashboardBoardCard => Boolean(board))
      );
    } catch (value) {
      if (previousBoards) {
        setBoards(previousBoards);
      }
      showErrorToast(message, value instanceof Error ? value.message : t("dashboardLiveBoards"));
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
    }, RAIL_DROP_TARGET_HOLD_MS);
  }

  function commitBoardDrop(activeBoardId: string | null, targetBoardId: string | null) {
    dragCommittedRef.current = true;
    clearPendingDropTarget();
    draggingBoardIdRef.current = null;
    dropTargetBoardIdRef.current = null;
    setDraggingBoardId(null);
    setDropTargetBoardId(null);
    if (!activeBoardId || !targetBoardId || activeBoardId === targetBoardId) {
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
      const restoredDefinitions = await resetBoardOrder();
      setBoards((current) => sortDashboardBoards(applyBoardDefinitions(current, restoredDefinitions)));
      showSuccessToast(message, t("boardRestoreSmartOrderDone"));
    } catch (value) {
      showErrorToast(message, value instanceof Error ? value.message : t("dashboardLiveBoards"));
    } finally {
      setRestoringBoardOrder(false);
    }
  }

  return (
    <Card className="surface-card dashboard-live-board-rail">
      <div className="dashboard-live-board-rail__header">
        <div className="dashboard-live-board-rail__title">
          <h2 className="page-title text-lg font-semibold">{t("dashboardLiveBoards")}</h2>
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
            className="dashboard-live-board-rail__restore"
            loading={restoringBoardOrder}
            size="small"
            type="text"
            onClick={() => void handleRestoreBoardOrder()}
          >
            {t("boardRestoreSmartOrder")}
          </Button>
        ) : null}
      </div>
      <div
          className="dashboard-live-board-rail__grid"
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
          {hasBoards
            ? visibleBoards.map((board) => (
                <DashboardLiveBoardTile
                  key={board.id}
                  board={board}
                  orderedBoardIds={visibleBoards.map((item) => item.id)}
                  activeDraggingBoardId={draggingBoardId}
                  dragging={draggingBoardId === board.id}
                  placeholder={draggingBoardId === board.id}
                  dropTarget={dropTargetBoardId === board.id && draggingBoardId !== board.id}
                  shifting={Boolean(
                    draggingBoardId &&
                      draggingBoardId !== board.id &&
                      boardOrderIndexMap.get(board.id) !== previewBoardIndexMap.get(board.id)
                  )}
                  onDragStart={(boardId) => {
                    dragCommittedRef.current = false;
                    draggingBoardIdRef.current = boardId;
                    clearPendingDropTarget();
                    setDraggingBoardId(boardId);
                    setDropTargetBoardId(null);
                  }}
                  onDragEnd={() => {
                    clearPendingDropTarget();
                    dragCommittedRef.current = false;
                    draggingBoardIdRef.current = null;
                    dropTargetBoardIdRef.current = null;
                    setDraggingBoardId(null);
                    setDropTargetBoardId(null);
                  }}
                  onDragComplete={(activeBoardId) => {
                    const targetBoardId = dropTargetBoardIdRef.current;
                    if (!dragCommittedRef.current && activeBoardId && targetBoardId && activeBoardId !== targetBoardId) {
                      commitBoardDrop(activeBoardId, targetBoardId);
                      return;
                    }
                    clearPendingDropTarget();
                    dragCommittedRef.current = false;
                    draggingBoardIdRef.current = null;
                    dropTargetBoardIdRef.current = null;
                    setDraggingBoardId(null);
                    setDropTargetBoardId(null);
                  }}
                  onDragOverBoard={(targetBoardId) => {
                    scheduleDropTarget(targetBoardId);
                  }}
                  onDropOnBoard={(targetBoardId, activeBoardId) => {
                    commitBoardDrop(activeBoardId, targetBoardId);
                  }}
                  onEnterFullscreen={() => navigate(`/boards/${board.id}/live?from=dashboard`)}
                  onOpenBoard={() => navigate(`/boards?boardId=${board.id}`)}
                />
              ))
            : null}
          <button
            aria-label={t("boardCreate")}
            className="dashboard-live-board-add"
            type="button"
            onClick={() => navigate("/boards?create=1")}
          >
            <span aria-hidden="true" className="dashboard-live-board-add__plus">
              +
            </span>
            <span className="dashboard-live-board-add__label">{t("boardCreate")}</span>
          </button>
        </div>
    </Card>
  );
}

function DashboardLiveBoardTile({
  board,
  orderedBoardIds,
  activeDraggingBoardId,
  dragging,
  placeholder,
  dropTarget,
  shifting,
  onDragStart,
  onDragEnd,
  onDragComplete,
  onDragOverBoard,
  onDropOnBoard,
  onEnterFullscreen,
  onOpenBoard
}: {
  board: DashboardBoardCard;
  orderedBoardIds: string[];
  activeDraggingBoardId: string | null;
  dragging: boolean;
  placeholder: boolean;
  dropTarget: boolean;
  shifting: boolean;
  onDragStart: (boardId: string) => void;
  onDragEnd: () => void;
  onDragComplete: (activeBoardId: string) => void;
  onDragOverBoard: (targetBoardId: string) => void;
  onDropOnBoard: (targetBoardId: string, activeBoardId: string) => void;
  onEnterFullscreen: () => void;
  onOpenBoard: () => void;
}) {
  const { t } = useAppPreferences();
  const now = useCurrentTime();
  const targetIndex = useMemo(
    () => getRotatingIndex(board.items.length, board.rotationAnchorAt, now),
    [board.items.length, board.rotationAnchorAt, now]
  );
  const [visibleIndex, setVisibleIndex] = useState(targetIndex);
  const [phase, setPhase] = useState<"idle" | "out" | "in">("in");
  const currentItem = board.items[visibleIndex] ?? null;
  const carouselProgress = useMemo(
    () => calculateRotationProgress(board.rotationAnchorAt, now),
    [board.rotationAnchorAt, now]
  );
  const itemProgress = useMemo(
    () =>
      currentItem
        ? calculateItemProbeProgress(currentItem.startedAt, currentItem.intervalSeconds, now)
        : 0,
    [currentItem, now]
  );

  useEffect(() => {
    setVisibleIndex(targetIndex);
    setPhase("in");
  }, [board.id]);

  useEffect(() => {
    if (board.items.length <= 1 || targetIndex === visibleIndex) {
      return;
    }

    setPhase("out");
    const timeoutId = window.setTimeout(() => {
      setVisibleIndex(targetIndex);
      setPhase("in");
    }, FADE_OUT_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [board.items.length, targetIndex, visibleIndex]);

  useEffect(() => {
    if (phase !== "in") {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setPhase("idle");
    }, FADE_IN_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [phase, visibleIndex]);

  return (
    <div
      className={`dashboard-live-board-tile ${dragging ? "dashboard-live-board-tile--dragging" : ""} ${
        placeholder ? "dashboard-live-board-tile--placeholder" : ""
      } ${dropTarget ? "dashboard-live-board-tile--drop-target" : ""} ${
        dragging ? "dashboard-live-board-tile--drag-source" : ""
      } ${shifting ? "dashboard-live-board-tile--shifting" : ""}`}
      data-testid={`dashboard-live-board-${board.id}`}
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", board.id);
        attachDragPreview(event, "dashboard-live-board-tile--drag-source");
        onDragStart(board.id);
      }}
      onDragEnd={(event) => {
        event.currentTarget.classList.remove("dashboard-live-board-tile--drag-source");
        onDragComplete(event.dataTransfer.getData("text/plain") || board.id);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const activeBoardId = activeDraggingBoardId ?? event.dataTransfer.getData("text/plain");
        if (activeBoardId && !dropTarget && activeBoardId !== board.id) {
          onDragOverBoard(board.id);
          return;
        }
        if (
          shouldActivateHorizontalDropTarget(
            event,
            activeBoardId,
            board.id,
            orderedBoardIds
          )
        ) {
          onDragOverBoard(board.id);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (placeholder) {
          return;
        }
        event.stopPropagation();
        onDropOnBoard(board.id, activeDraggingBoardId ?? event.dataTransfer.getData("text/plain"));
      }}
      onClick={onOpenBoard}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpenBoard();
        }
      }}
    >
      {!placeholder ? (
        <>
      <div className="dashboard-live-board-tile__header">
          <div className="dashboard-live-board-tile__name" title={board.name}>
            {board.name}
          </div>
        <Button
          aria-label={t("boardLiveAction")}
          className="dashboard-live-board-tile__action"
          icon={<FullscreenOutlined />}
          size="small"
          type="text"
          onClick={(event) => {
            event.stopPropagation();
            onEnterFullscreen();
          }}
        />
      </div>
      <div className="dashboard-live-board-tile__summary">
        <span>{board.healthyItems} / {board.totalItems}</span>
      </div>
      {currentItem ? (
        <>
          <div className={`dashboard-live-board-tile__body dashboard-live-board-tile__body--${phase}`}>
            <div className="dashboard-live-board-tile__body-copy">
              <div
                className="dashboard-live-board-tile__eyebrow"
                title={formatDashboardItemSubtitle(currentItem, t)}
              >
                {formatDashboardItemSubtitle(currentItem, t)}
              </div>
              {currentItem.addressLine ? (
                <div className="dashboard-live-board-tile__address" title={currentItem.addressLine}>
                  {currentItem.addressLine}
                </div>
              ) : null}
              <div className="dashboard-live-board-tile__monitor-name" title={currentItem.title}>
                {currentItem.title}
              </div>
            </div>
            <LiveBoardRing progress={itemProgress} status={currentItem.status} />
          </div>
          {board.items.length > 1 ? (
            <div className="dashboard-live-board-tile__rotation-countdown" aria-hidden="true">
              <div
                className="dashboard-live-board-tile__rotation-countdown-fill"
                style={
                  {
                    "--dashboard-rotation-progress": clampProgress(carouselProgress)
                  } as CSSProperties
                }
              />
            </div>
          ) : null}
        </>
      ) : (
        <div className="dashboard-live-board-tile__empty">0 / 0</div>
      )}
        </>
      ) : null}
    </div>
  );
}

function syncDashboardBoards(currentBoards: DashboardBoardCard[], sourceBoards: DashboardBoardCard[]) {
  if (currentBoards.length === 0) {
    return sortDashboardBoards(sourceBoards);
  }

  const sourceMap = new Map(sourceBoards.map((board) => [board.id, board] as const));
  const nextBoards: DashboardBoardCard[] = [];

  for (const board of currentBoards) {
    const nextBoard = sourceMap.get(board.id);
    if (!nextBoard) {
      continue;
    }

    nextBoards.push(nextBoard);
    sourceMap.delete(board.id);
  }

  nextBoards.push(...sourceMap.values());
  return sortDashboardBoards(nextBoards);
}

function applyBoardDefinitions(currentBoards: DashboardBoardCard[], definitions: BoardDefinition[]) {
  const definitionMap = new Map(definitions.map((board) => [board.id, board] as const));

  return currentBoards
    .map((board) => {
      const nextDefinition = definitionMap.get(board.id);
      return nextDefinition
        ? {
            ...board,
            name: nextDefinition.name,
            createdAt: nextDefinition.createdAt,
            displayOrder: nextDefinition.displayOrder
          }
        : board;
    })
    .filter((board) => definitionMap.has(board.id));
}

function sortDashboardBoards(boards: DashboardBoardCard[]) {
  const hasManualOrder = boards.some((board) => board.displayOrder !== null);
  const nextBoards = [...boards];

  nextBoards.sort((left, right) => {
    if (hasManualOrder) {
      const leftOrder = left.displayOrder ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.displayOrder ?? Number.MAX_SAFE_INTEGER;
      return leftOrder - rightOrder || Date.parse(left.createdAt) - Date.parse(right.createdAt);
    }

    if (left.rank !== right.rank) {
      return left.rank - right.rank;
    }

    return Date.parse(right.createdAt) - Date.parse(left.createdAt);
  });

  return nextBoards;
}

function useCurrentTime() {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 100);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  return now;
}

function getRotatingIndex(length: number, anchorAt: string, now: number) {
  if (length <= 1) {
    return 0;
  }

  const anchorMs = Date.parse(anchorAt);
  if (Number.isNaN(anchorMs)) {
    return 0;
  }

  const elapsedMs = Math.max(0, now - anchorMs);
  return Math.floor(elapsedMs / ROTATE_INTERVAL_MS) % length;
}

function calculateRotationProgress(anchorAt: string, now: number) {
  const anchorMs = Date.parse(anchorAt);
  if (Number.isNaN(anchorMs)) {
    return 0;
  }

  const elapsedMs = Math.max(0, now - anchorMs);
  return (elapsedMs % ROTATE_INTERVAL_MS) / ROTATE_INTERVAL_MS;
}

function calculateItemProbeProgress(startedAt: string | null, intervalSeconds: number, now: number) {
  if (!startedAt || intervalSeconds <= 0) {
    return 0;
  }

  const startedAtMs = Date.parse(startedAt);
  if (Number.isNaN(startedAtMs)) {
    return 0;
  }

  const intervalMs = intervalSeconds * 1000;
  const elapsedMs = Math.max(0, now - startedAtMs);
  return (elapsedMs % intervalMs) / intervalMs;
}

function clampProgress(value: number) {
  const clamped = Math.min(1, Math.max(0, value));
  return Number.isFinite(clamped) ? clamped : 0;
}

function formatDashboardItemSubtitle(
  item: DashboardBoardCard["items"][number],
  t: (key: TranslationKey) => string
) {
  return `${t("monitor")} · ${item.groupName ?? t("boardStatusUnknown")}`;
}
