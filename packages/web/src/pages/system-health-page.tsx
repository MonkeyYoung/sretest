import { App as AntdApp, Button, Card, Empty, List, Space, Spin, Table, Tag } from "antd";
import { useMemo, useState } from "react";
import { useAppPreferences } from "../context/app-provider";
import { usePollingTask } from "../hooks/use-polling-task";
import { fetchSystemHealth, runSystemSelfCheck } from "../services/system-health";
import { showErrorToast, showSuccessToast } from "../services/toast";
import type {
  SystemHealthResponse,
  SystemRequestEntry,
  SystemSelfCheckResult,
  UpcomingSystemRequestEntry
} from "../types/system-health";

type RequestTabKey = "inFlight" | "recent" | "upcoming";

export function SystemHealthPage() {
  const { message } = AntdApp.useApp();
  const { t } = useAppPreferences();
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningCheck, setRunningCheck] = useState(false);
  const [activeTab, setActiveTab] = useState<RequestTabKey>("inFlight");
  const [requestListExpanded, setRequestListExpanded] = useState(false);

  const loadData = async () => {
    const nextHealth = await fetchSystemHealth();
    setHealth(nextHealth);
  };

  usePollingTask(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } catch (error) {
      showErrorToast(message, error instanceof Error ? error.message : "Unable to load system health");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const handleRunSelfCheck = async () => {
    setRunningCheck(true);
    try {
      const result = await runSystemSelfCheck();
      setHealth((current) => (current ? { ...current, latestSelfCheck: result } : current));
      showSuccessToast(message, t("systemHealthRunCheck"));
    } catch (error) {
      showErrorToast(message, error instanceof Error ? error.message : "Unable to run self-check");
    } finally {
      setRunningCheck(false);
    }
  };

  const requestData: SystemRequestEntry[] | UpcomingSystemRequestEntry[] =
    activeTab === "inFlight"
      ? health?.requests.inFlight ?? []
      : activeTab === "recent"
        ? health?.requests.recent ?? []
        : health?.requests.upcoming ?? [];
  const requestEntries =
    activeTab === "upcoming" ? [] : ((requestData as SystemRequestEntry[]) ?? []);
  const displayedRequestData: SystemRequestEntry[] =
    activeTab === "upcoming"
      ? []
      : requestListExpanded
        ? requestEntries
        : requestEntries.slice(0, 8);
  const shouldShowRequestExpand = activeTab !== "upcoming" && requestEntries.length > 8;
  const primarySummary = useMemo(
    () => [
      {
        key: "scheduler",
        title: t("systemHealthScheduler"),
        value: health?.summary.schedulerStatus ?? "-"
      },
      {
        key: "queued",
        title: t("systemHealthQueuedRequests"),
        value: health?.summary.queuedRequestCount ?? 0
      },
      {
        key: "inflight",
        title: t("systemHealthInFlightRequests"),
        value: health?.summary.inFlightRequestCount ?? 0
      },
      {
        key: "drift",
        title: t("systemHealthSchedulerDrift"),
        value: health?.summary.schedulerDriftMs ?? 0,
        suffix: "ms"
      }
    ],
    [
      health?.summary.inFlightRequestCount,
      health?.summary.queuedRequestCount,
      health?.summary.schedulerDriftMs,
      health?.summary.schedulerStatus,
      t
    ]
  );
  const secondarySummary = useMemo(
    () => [
      { key: "api", label: t("systemHealthApi"), value: health?.summary.apiStatus ?? "-" },
      { key: "database", label: t("systemHealthDatabase"), value: health?.summary.databaseStatus ?? "-" },
      { key: "overdue", label: t("systemHealthOverdueRequests"), value: String(health?.summary.overdueRequestCount ?? 0) },
      { key: "monitor", label: t("systemHealthMonitorCount"), value: String(health?.summary.monitorCount ?? 0) },
      { key: "board", label: t("systemHealthBoardCount"), value: String(health?.summary.boardCount ?? 0) },
      {
        key: "schedulerRun",
        label: t("systemHealthLastSchedulerRun"),
        value: formatDateTime(health?.summary.lastSchedulerRunAt)
      },
      {
        key: "successProbe",
        label: t("systemHealthLastSuccessfulProbe"),
        value: formatDateTime(health?.summary.lastSuccessfulProbeAt)
      }
    ],
    [
      health?.summary.apiStatus,
      health?.summary.boardCount,
      health?.summary.databaseStatus,
      health?.summary.lastSchedulerRunAt,
      health?.summary.lastSuccessfulProbeAt,
      health?.summary.monitorCount,
      health?.summary.overdueRequestCount,
      t
    ]
  );

  if (loading || !health) {
    return <Spin size="large" />;
  }

  return (
    <div className="space-y-6">
      <div className="page-header-block">
        <h1 className="page-heading">{t("systemHealthTitle")}</h1>
        <p className="page-description">{t("systemHealthSubtitle")}</p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button
          onClick={() => {
            setRefreshing(true);
            void loadData()
              .catch((error) => {
                showErrorToast(message, error instanceof Error ? error.message : "Unable to refresh system health");
              })
              .finally(() => {
                setRefreshing(false);
              });
          }}
          loading={refreshing}
        >
          {t("systemHealthRefresh")}
        </Button>
        <Button type="primary" onClick={() => void handleRunSelfCheck()} loading={runningCheck}>
          {t("systemHealthRunCheck")}
        </Button>
      </div>

      <Card className="surface-card">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="page-title text-lg font-semibold">{t("systemHealthOverview")}</h2>
          <Tag className={statusTagClassName(health.summary.schedulerStatus)}>{health.summary.schedulerStatus}</Tag>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {primarySummary.map((item) => (
            <MetricTile
              key={item.key}
              label={item.title}
              value={item.value}
              suffix={item.suffix}
              tone={summaryTone(item.value)}
            />
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {secondarySummary.map((item) => (
            <MetricTile
              key={item.key}
              label={item.label}
              value={item.value}
              secondary
              tone={summaryTone(item.value)}
            />
          ))}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.95fr)]">
        <Card className="surface-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="page-title text-lg font-semibold">{t("systemHealthLiveRequests")}</h2>
            <Space size="small">
              <Button type={activeTab === "inFlight" ? "primary" : "default"} onClick={() => setActiveTab("inFlight")}>
                {t("systemHealthLiveRequests")}
              </Button>
              <Button type={activeTab === "recent" ? "primary" : "default"} onClick={() => setActiveTab("recent")}>
                {t("systemHealthRecentRequests")}
              </Button>
              <Button type={activeTab === "upcoming" ? "primary" : "default"} onClick={() => setActiveTab("upcoming")}>
                {t("systemHealthUpcomingRequests")}
              </Button>
            </Space>
          </div>
          {activeTab === "upcoming" ? (
            health.requests.upcoming.length > 0 ? (
              <List
                dataSource={health.requests.upcoming}
                renderItem={(item) => (
                  <List.Item>
                    <List.Item.Meta title={item.label} description={item.target} />
                    <div className="text-right text-sm">
                      <div>{formatDateTime(item.nextRunAt)}</div>
                      <div>{item.waitMs} ms</div>
                    </div>
                  </List.Item>
                )}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("systemHealthNoUpcoming")} />
            )
          ) : requestData.length > 0 ? (
            <>
              <Table<SystemRequestEntry>
              rowKey="id"
              dataSource={displayedRequestData}
              pagination={false}
              tableLayout="fixed"
              columns={[
                {
                  title: t("monitor"),
                  dataIndex: "label",
                  render: (value: string, record) => (
                    <div>
                      <div>{value}</div>
                      <div className="text-xs opacity-70">{record.target}</div>
                    </div>
                  )
                },
                {
                  title: t("status"),
                  width: 120,
                  render: (_, record) => <Tag className={statusTagClassName(record.status)}>{record.status}</Tag>
                },
                {
                  title: t("time"),
                  width: 180,
                  render: (_, record) => formatDateTime(record.finishedAt ?? record.startedAt)
                },
                {
                  title: t("details"),
                  width: 200,
                  render: (_, record) => formatRequestDetails(record)
                }
              ]}
            />
              {shouldShowRequestExpand ? (
                <div className="mt-4 flex justify-end">
                  <Button onClick={() => setRequestListExpanded((current) => !current)}>
                    {requestListExpanded ? t("collapse") : t("viewMore")}
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("systemHealthNoRequests")} />
          )}
        </Card>

        <div className="space-y-6">
          <Card className="surface-card">
            <h2 className="page-title mb-4 text-lg font-semibold">{t("systemHealthLatestCheck")}</h2>
            {health.latestSelfCheck ? (
              <SystemSelfCheckCard result={health.latestSelfCheck} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("systemHealthNoDiagnostics")} />
            )}
          </Card>

          <Card className="surface-card">
            <h2 className="page-title mb-4 text-lg font-semibold">{t("systemHealthDiagnostics")}</h2>
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-sm font-medium opacity-70">{t("outcome")}</div>
                <Space wrap>
                  {Object.entries(health.diagnostics.statusCounts).map(([status, count]) => (
                    <Tag key={status} className={statusTagClassName(status)}>
                      {status}: {count}
                    </Tag>
                  ))}
                </Space>
              </div>
              <div>
                <div className="mb-2 text-sm font-medium opacity-70">{t("systemHealthStageAverages")}</div>
                <div className="text-sm opacity-80">
                  {formatStageSummary(t, health.diagnostics.stageAverages.queueWaitMs, health.diagnostics.stageAverages.executionMs, health.diagnostics.stageAverages.persistMs)}
                </div>
              </div>
              <div>
                <div className="mb-2 text-sm font-medium opacity-70">{t("systemHealthStageMaxima")}</div>
                <div className="space-y-2 text-sm opacity-80">
                  {renderStagePeak(t, health.diagnostics.stageMaxima.queueWaitMs, t("systemHealthQueue"))}
                  {renderStagePeak(t, health.diagnostics.stageMaxima.executionMs, t("systemHealthExecution"))}
                  {renderStagePeak(t, health.diagnostics.stageMaxima.persistMs, t("systemHealthPersist"))}
                  {renderStagePeak(t, health.diagnostics.stageMaxima.totalMs, t("systemHealthTotal"))}
                </div>
              </div>
              <div>
                <div className="mb-2 text-sm font-medium opacity-70">Top slow</div>
                {health.diagnostics.slowRequests.length > 0 ? (
                  <List
                    size="small"
                    dataSource={health.diagnostics.slowRequests}
                    renderItem={(item) => (
                      <List.Item>
                        <List.Item.Meta
                          title={item.label}
                          description={`${item.target} · ${formatStageSummary(t, item.queueWaitMs, item.executionMs, item.persistMs)}`}
                        />
                        <div>{item.durationMs} ms</div>
                      </List.Item>
                    )}
                  />
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("systemHealthNoDiagnostics")} />
                )}
              </div>
              <div>
                <div className="mb-2 text-sm font-medium opacity-70">Failure reasons</div>
                {health.diagnostics.failureReasons.length > 0 ? (
                  <List
                    size="small"
                    dataSource={health.diagnostics.failureReasons}
                    renderItem={(item) => (
                      <List.Item>
                        <List.Item.Meta title={item.reason} />
                        <div>{item.count}</div>
                      </List.Item>
                    )}
                  />
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("systemHealthNoDiagnostics")} />
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function SystemSelfCheckCard({ result }: { result: SystemSelfCheckResult }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Tag className={statusTagClassName(result.status)}>{result.status}</Tag>
        <span className="text-sm opacity-70">{result.durationMs} ms</span>
      </div>
      <List
        size="small"
        dataSource={result.checks}
        renderItem={(item) => (
          <List.Item>
            <List.Item.Meta title={item.label} description={item.details} />
            <div className="text-right text-sm">
              <Tag className={statusTagClassName(item.status)}>{item.status}</Tag>
              <div>{item.latencyMs} ms</div>
            </div>
          </List.Item>
        )}
      />
    </div>
  );
}

function MetricTile({
  label,
  value,
  suffix,
  secondary = false,
  tone = ""
}: {
  label: string;
  value: string | number;
  suffix?: string;
  secondary?: boolean;
  tone?: "" | "healthy" | "warning" | "neutral" | "error";
}) {
  const className = [
    "system-health-metric-card",
    secondary ? "system-health-metric-card--secondary" : "",
    tone ? `system-health-metric-card--${tone}` : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      <span className="system-health-metric-card__label">{label}</span>
      <div className="system-health-metric-card__value-row">
        <span className="system-health-metric-card__value">{value}</span>
        {suffix ? <span className="system-health-metric-card__suffix">{suffix}</span> : null}
      </div>
    </div>
  );
}

function statusTagClassName(status: string) {
  if (status === "healthy" || status === "health" || status === "success" || status === "running") {
    return "system-health-status-tag system-health-status-tag--healthy";
  }

  if (status === "warning") {
    return "system-health-status-tag system-health-status-tag--warning";
  }

  if (status === "blocked") {
    return "system-health-status-tag system-health-status-tag--neutral";
  }

  return "system-health-status-tag system-health-status-tag--error";
}

function summaryTone(value: string | number) {
  const normalized = String(value).trim().toLowerCase();
  if (normalized === "healthy" || normalized === "health" || normalized === "success" || normalized === "running") {
    return "healthy";
  }

  if (normalized === "warning") {
    return "warning";
  }

  if (normalized === "blocked" || normalized === "unknown") {
    return "neutral";
  }

  if (normalized === "failure" || normalized === "error" || normalized === "timeout") {
    return "error";
  }

  return "";
}

function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return "-";
  }

  return new Date(value).toLocaleString();
}

function formatRequestDetails(record: SystemRequestEntry) {
  const details = [];
  if (record.statusCode) {
    details.push(`HTTP ${record.statusCode}`);
  }
  details.push(formatStageSummaryLabel(record.queueWaitMs, record.executionMs, record.persistMs));
  details.push(`${record.durationMs} ms`);
  if (record.errorMessage) {
    details.push(record.errorMessage);
  }
  return details.join(" · ");
}

function formatStageSummary(
  t: (key: "systemHealthQueue" | "systemHealthExecution" | "systemHealthPersist") => string,
  queueWaitMs: number,
  executionMs: number,
  persistMs: number
) {
  return formatStageSummaryLabel(queueWaitMs, executionMs, persistMs, {
    queueLabel: t("systemHealthQueue"),
    executionLabel: t("systemHealthExecution"),
    persistLabel: t("systemHealthPersist")
  });
}

function formatStageSummaryLabel(
  queueWaitMs: number,
  executionMs: number,
  persistMs: number,
  labels: {
    queueLabel: string;
    executionLabel: string;
    persistLabel: string;
  } = {
    queueLabel: "queue",
    executionLabel: "exec",
    persistLabel: "persist"
  }
) {
  return `${labels.queueLabel} ${queueWaitMs} ms · ${labels.executionLabel} ${executionMs} ms · ${labels.persistLabel} ${persistMs} ms`;
}

function renderStagePeak(
  t: (key: "systemHealthNoDiagnostics") => string,
  peak: { label: string; value: number } | null,
  label: string
) {
  if (!peak) {
    return <div>{label}: {t("systemHealthNoDiagnostics")}</div>;
  }

  return <div>{label}: {peak.label} · {peak.value} ms</div>;
}
