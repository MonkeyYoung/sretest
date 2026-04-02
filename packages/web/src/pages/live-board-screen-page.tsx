import { LeftOutlined } from "@ant-design/icons";
import { Alert, Descriptions, Drawer, List, Spin } from "antd";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LiveBoardCard } from "../components/live-board-card";
import { useAppPreferences } from "../context/app-provider";
import { usePollingTask } from "../hooks/use-polling-task";
import { fetchBoardDetail, fetchBoardItemDetail } from "../services/boards";
import { ApiError } from "../services/http";
import { fetchMonitorDetail } from "../services/monitors";
import type { BoardDetail, BoardItemDetail } from "../types/boards";
import type { MonitorDetail } from "../types/monitors";

type MonitorDetailMap = Record<string, MonitorDetail | null>;
type BoardItemDetailMap = Record<string, BoardItemDetail>;
type LiveBoardStatus = "success" | "failure" | "warning" | "unknown" | "disabled";

export function LiveBoardScreenPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { t } = useAppPreferences();
  const [boardDetail, setBoardDetail] = useState<BoardDetail | null>(null);
  const [boardItemDetails, setBoardItemDetails] = useState<BoardItemDetailMap>({});
  const [monitorDetails, setMonitorDetails] = useState<MonitorDetailMap>({});
  const [error, setError] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const isBrowserFullscreen = useBrowserFullscreen();
  const backTo = searchParams.get("from") === "boards" && id ? `/boards?boardId=${id}` : "/";

  usePollingTask(() => {
    if (!id) {
      return;
    }

    return loadBoardDetail(id);
  }, [id]);

  const liveItems = useMemo(() => {
    if (!boardDetail) {
      return [];
    }

    return boardDetail.items
      .map((item) => {
        const currentBoardItem = boardItemDetails[item.id] ?? item;

        if (currentBoardItem.source.type === "monitor") {
          const monitorId = currentBoardItem.source.monitorId;
          const monitor = monitorDetails[monitorId] ?? currentBoardItem.monitorSnapshot ?? undefined;
          const latestResult = monitor?.recentResults[0] ?? currentBoardItem.latestMonitorResult ?? null;
          const isMissingMonitor = monitorDetails[monitorId] === null || currentBoardItem.monitorSnapshot === null;
          const isDisabledMonitor = Boolean(monitor && !monitor.enabled);

        return {
          id: currentBoardItem.id,
          sourceType: "monitor" as const,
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
            errorMessage: latestResult?.errorMessage ?? (isMissingMonitor ? t("deletedMonitorError") : isDisabledMonitor ? t("disabledMonitorError") : null),
            metrics: monitor
              ? {
                  successRate: monitor.metrics.successRate,
                  averageLatencyMs: monitor.metrics.averageLatencyMs,
                  p95LatencyMs: monitor.metrics.p95LatencyMs
                }
              : undefined,
            onRefreshDue: isDisabledMonitor ? undefined : () => refreshMonitorItem(monitorId)
          };
        }

        if (currentBoardItem.source.type === "http") {
        return {
          id: currentBoardItem.id,
          sourceType: "board" as const,
          title: currentBoardItem.source.name,
          subtitle: `${t("monitorTypeHttp")} · ${currentBoardItem.source.groupName}`,
            addressLine: currentBoardItem.source.url,
            status: (currentBoardItem.probeMetrics?.displayStatus ?? currentBoardItem.probeMetrics?.latestStatus ?? currentBoardItem.latestProbeResult?.status ?? "unknown") as LiveBoardStatus,
            startedAt: currentBoardItem.latestProbeResult?.startedAt ?? null,
            durationMs: currentBoardItem.latestProbeResult?.durationMs ?? null,
            intervalSeconds: currentBoardItem.source.intervalSeconds,
            errorMessage: currentBoardItem.latestProbeResult?.errorMessage ?? null,
            onRefreshDue: () => refreshBoardItem(currentBoardItem.id)
          };
        }

        return {
          id: currentBoardItem.id,
          sourceType: "board" as const,
          title: currentBoardItem.source.name,
          subtitle: `${t("monitorTypeTcp")} · ${currentBoardItem.source.groupName}`,
          addressLine: `${currentBoardItem.source.host}:${currentBoardItem.source.port}`,
        status: (currentBoardItem.probeMetrics?.displayStatus ?? currentBoardItem.probeMetrics?.latestStatus ?? currentBoardItem.latestProbeResult?.status ?? "unknown") as LiveBoardStatus,
          startedAt: currentBoardItem.latestProbeResult?.startedAt ?? null,
          durationMs: currentBoardItem.latestProbeResult?.durationMs ?? null,
          intervalSeconds: currentBoardItem.source.intervalSeconds,
          errorMessage: currentBoardItem.latestProbeResult?.errorMessage ?? null,
          onRefreshDue: () => refreshBoardItem(currentBoardItem.id)
        };
      })
      .sort((left, right) => statusRank(left.status) - statusRank(right.status) || left.title.localeCompare(right.title));
  }, [boardDetail, boardItemDetails, monitorDetails, t]);

  const selectedBoardItem = selectedItemId
    ? boardItemDetails[selectedItemId] ?? boardDetail?.items.find((item) => item.id === selectedItemId) ?? null
    : null;
  const selectedMonitorDetail =
    selectedBoardItem?.source.type === "monitor"
      ? monitorDetails[selectedBoardItem.source.monitorId] ??
        createMonitorDetailFromSnapshot(selectedBoardItem.monitorSnapshot ?? null)
      : null;
  const recentBoardResults =
    selectedBoardItem?.source.type === "monitor" ? [] : (selectedBoardItem?.recentProbeResults ?? []);
  const selectedBoardSource =
    selectedBoardItem && selectedBoardItem.source.type !== "monitor" ? selectedBoardItem.source : null;
  const selectedDetailTitle = selectedMonitorDetail?.name ?? (selectedBoardItem?.source.type === "monitor" ? null : selectedBoardItem?.source.name);

  async function loadBoardDetail(boardId: string) {
    try {
      const nextBoard = await fetchBoardDetail(boardId);
      setBoardDetail(nextBoard);
      setBoardItemDetails(Object.fromEntries(nextBoard.items.map((item) => [item.id, item])));
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : t("boardDetail"));
    }
  }

  async function refreshBoardItem(itemId: string) {
    if (!id) {
      return;
    }

    const nextItem = await fetchBoardItemDetail(id, itemId);
    setBoardItemDetails((current) => ({
      ...current,
      [itemId]: nextItem
    }));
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

      setError(value instanceof Error ? value.message : t("liveBoards"));
    }
  }

  if (error) {
    return <Alert type="error" message={error} />;
  }

  if (!boardDetail) {
    return <Spin size="large" />;
  }

  return (
    <div className="live-board-screen">
      <div className="live-board-screen__toolbar">
        <div className="live-board-screen__heading">
          <h1 className="live-board-screen__title">{boardDetail.name}</h1>
          <p className="live-board-screen__subtitle">{t("liveBoardNow")}</p>
        </div>
        {!isBrowserFullscreen ? (
          <Link className="live-board-screen__back" to={backTo}>
            <LeftOutlined />
            {searchParams.get("from") === "boards" ? t("liveBoardBackToBoards") : t("liveBoardBack")}
          </Link>
        ) : null}
      </div>

      {liveItems.length === 0 ? (
        <div className="live-board-screen__empty">{t("liveBoardEmpty")}</div>
      ) : (
        <div className="live-board-screen__grid">
          {liveItems.map((item) => (
            <LiveBoardCard
              key={item.id}
              addressLine={item.addressLine}
              durationMs={item.durationMs}
              errorMessage={item.errorMessage}
              intervalSeconds={item.intervalSeconds}
              metrics={item.metrics}
              onRefreshDue={item.onRefreshDue}
              startedAt={item.startedAt}
              status={item.status}
              subtitle={item.subtitle}
              title={item.title}
              onClick={() => void handleOpenItemDetail(item.id, item.sourceType)}
            />
          ))}
        </div>
      )}
      <Drawer
        className="live-board-screen__drawer"
        open={Boolean(selectedItemId)}
        title={selectedDetailTitle ?? ""}
        width={440}
        onClose={() => setSelectedItemId(null)}
      >
        {selectedMonitorDetail ? (
          <div className="space-y-4">
            <Descriptions
              column={1}
              items={[
                { key: "status", label: t("latestStatus"), children: renderStatusLabel(selectedMonitorDetail.metrics.displayStatus ?? selectedMonitorDetail.metrics.latestStatus, t) },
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

    if (id) {
      const detail = await fetchBoardItemDetail(id, itemId);
      setBoardItemDetails((current) => ({
        ...current,
        [itemId]: detail
      }));
    }
  }
}

function renderStatusLabel(status: LiveBoardStatus, t: ReturnType<typeof useAppPreferences>["t"]) {
  if (status === "success") {
    return t("boardStatusSuccess");
  }

  if (status === "warning") {
    return t("boardStatusWarning");
  }

  if (status === "failure") {
    return t("boardStatusFailure");
  }

  if (status === "disabled") {
    return t("monitorStatusDisabled");
  }

  return t("boardStatusUnknown");
}

function useBrowserFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(() => detectBrowserFullscreen());

  useEffect(() => {
    const handleChange = () => {
      setIsFullscreen(detectBrowserFullscreen());
    };

    window.addEventListener("resize", handleChange);
    document.addEventListener("fullscreenchange", handleChange);

    return () => {
      window.removeEventListener("resize", handleChange);
      document.removeEventListener("fullscreenchange", handleChange);
    };
  }, []);

  return isFullscreen;
}

function detectBrowserFullscreen() {
  if (typeof window === "undefined") {
    return false;
  }

  if (document.fullscreenElement) {
    return true;
  }

  return Math.abs(window.innerHeight - window.screen.height) <= 4 && Math.abs(window.innerWidth - window.screen.width) <= 4;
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
