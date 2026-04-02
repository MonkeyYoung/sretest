import { Alert, Button, Card, Descriptions, List, Spin } from "antd";
import { useState } from "react";
import { AppPagination } from "../components/app-pagination";
import { useParams } from "react-router-dom";
import { StatusBadge } from "../components/status-badge";
import { useAppPreferences } from "../context/app-provider";
import { usePollingTask } from "../hooks/use-polling-task";
import { fetchMonitorDetail } from "../services/monitors";
import type { MonitorDetail } from "../types/monitors";

export function MonitorDetailPage() {
  const { id = "" } = useParams();
  const [detail, setDetail] = useState<MonitorDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortBy, setSortBy] = useState<"startedAt" | "durationMs">("startedAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const { t } = useAppPreferences();

  usePollingTask(async () => {
    try {
      const nextDetail = await fetchMonitorDetail(id, page, pageSize, sortBy, sortDirection);
      setDetail(nextDetail);
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : "Unable to load monitor detail");
    }
  }, [id, page, pageSize, sortBy, sortDirection]);

  if (error) {
    return <Alert type="error" message={error} />;
  }

  if (!detail) {
    return <Spin size="large" />;
  }

  const recentResultsPage = detail.recentResultsPage ?? {
    page,
    pageSize: 10,
    total: detail.recentResults.length
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title text-2xl font-semibold">{detail.name}</h1>
          <p className="page-subtitle text-sm">
            {detail.type === "tcp" ? `${detail.type.toUpperCase()} ${detail.address}` : `${detail.method} ${detail.address}`}
          </p>
        </div>
      </div>
      <Card className="surface-card">
        <Descriptions
          column={2}
          items={[
            {
              key: "status",
              label: t("latestStatus"),
              children: <StatusBadge status={detail.metrics.displayStatus ?? detail.metrics.latestStatus} />
            },
            {
              key: "enabled",
              label: t("status"),
              children: detail.enabled ? t("toggleEnabled") : t("monitorStatusDisabled")
            },
            { key: "success", label: t("successRate"), children: `${detail.metrics.successRate}%` },
            { key: "avg", label: t("averageLatency"), children: `${detail.metrics.averageLatencyMs} ms` },
            { key: "p95", label: t("p95"), children: `${detail.metrics.p95LatencyMs} ms` },
            { key: "interval", label: t("interval"), children: `${detail.intervalSeconds}s` },
                { key: "timeout", label: t("timeout"), children: `${detail.timeoutMs} ms` },
                ...(detail.type === "http" && detail.latencyWarningThresholdMs
                  ? [
                      {
                        key: "latencyWarningThresholdMs",
                        label: t("formLatencyWarningThreshold"),
                        children: `${detail.latencyWarningThresholdMs} ms`
                      }
                    ]
                  : []),
                ...(detail.type === "http"
              ? [
                  {
                    key: "followRedirects",
                    label: t("formFollowRedirects"),
                    children: detail.followRedirects ? t("toggleEnabled") : t("toggleDisabled")
                  }
                ]
              : [])
          ]}
        />
      </Card>
      <Card className="surface-card">
        <div className="monitor-history-toolbar">
          <div className="monitor-history-toolbar__group" aria-label={t("monitorHistorySortField")}>
            <Button
              className={sortBy === "startedAt" ? "action-button action-button--edit" : undefined}
              type={sortBy === "startedAt" ? "default" : "text"}
              onClick={() => {
                setPage(1);
                setSortBy("startedAt");
              }}
            >
              {t("probeTime")}
            </Button>
            <Button
              className={sortBy === "durationMs" ? "action-button action-button--edit" : undefined}
              type={sortBy === "durationMs" ? "default" : "text"}
              onClick={() => {
                setPage(1);
                setSortBy("durationMs");
              }}
            >
              {t("apiConsoleDuration")}
            </Button>
          </div>
          <div className="monitor-history-toolbar__group" aria-label={t("monitorHistorySortDirection")}>
            <Button
              className={sortDirection === "desc" ? "action-button action-button--edit" : undefined}
              type={sortDirection === "desc" ? "default" : "text"}
              onClick={() => {
                setPage(1);
                setSortDirection("desc");
              }}
            >
              {t("sortDescending")}
            </Button>
            <Button
              className={sortDirection === "asc" ? "action-button action-button--edit" : undefined}
              type={sortDirection === "asc" ? "default" : "text"}
              onClick={() => {
                setPage(1);
                setSortDirection("asc");
              }}
            >
              {t("sortAscending")}
            </Button>
          </div>
        </div>
        <List
          dataSource={detail.recentResults}
          renderItem={(item) => (
            <List.Item>
              <div className="flex w-full items-center justify-between gap-4">
                <div>
                  <div className="page-title text-sm font-medium">
                    {t("probeTime")}: {new Date(item.startedAt).toLocaleString()}
                  </div>
                  <div className="page-subtitle text-sm">
                    {item.errorMessage ??
                      (detail.type === "tcp" ? "TCP connect ok" : `HTTP ${item.statusCode ?? "-"}`)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="page-subtitle text-sm">{item.durationMs} ms</span>
                  <StatusBadge status={item.status} />
                </div>
              </div>
            </List.Item>
          )}
        />
        {recentResultsPage.total > recentResultsPage.pageSize ? (
          <div className="pt-4">
            <AppPagination
              align="end"
              current={recentResultsPage.page}
              pageSize={recentResultsPage.pageSize}
              total={recentResultsPage.total}
              onChange={(nextPage, nextPageSize) => {
                setPage(nextPage);
                if (nextPageSize !== recentResultsPage.pageSize) {
                  setPageSize(nextPageSize);
                }
              }}
            />
          </div>
        ) : null}
      </Card>
    </div>
  );
}
