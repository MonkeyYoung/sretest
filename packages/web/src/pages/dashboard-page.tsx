import { DownOutlined, UpOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Select, Space, Spin, Table, Typography } from "antd";
import { useState } from "react";
import { Link } from "react-router-dom";
import { LatencyChart, prepareLatencyChartMonitors, type LatencySortMode } from "../components/latency-chart";
import { DashboardLiveBoardRail } from "../components/dashboard-live-board-rail";
import { MetricCard } from "../components/metric-card";
import { OverallHealthCard } from "../components/overall-health-card";
import { StatusBadge } from "../components/status-badge";
import { useAppPreferences } from "../context/app-provider";
import { usePollingTask } from "../hooks/use-polling-task";
import { fetchDashboard } from "../services/monitors";
import type { DashboardData } from "../types/monitors";

type MonitorSortField = "status" | "successRate" | "p95";
type SortDirection = "desc" | "asc";

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState("all");
  const [sortMode, setSortMode] = useState<LatencySortMode>("p95-desc");
  const [monitorSort, setMonitorSort] = useState<{ field: MonitorSortField; direction: SortDirection }>({
    field: "status",
    direction: "desc"
  });
  const { t } = useAppPreferences();

  usePollingTask(async () => {
    try {
      const nextData = await fetchDashboard();
      setData(nextData);
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : "Unable to load dashboard");
    }
  }, []);

  if (error) {
    return <Alert type="error" message={error} />;
  }

  if (!data) {
    return <Spin size="large" />;
  }

  const groupOptions = [
    { label: t("allGroups"), value: "all" },
    ...Array.from(new Set(data.monitors.map((item) => item.groupName)))
      .sort((left, right) => left.localeCompare(right))
      .map((groupName) => ({ label: groupName, value: groupName }))
  ];
  const uniqueGroupCount = new Set(data.monitors.map((item) => item.groupName)).size;
  const chartMonitors = prepareLatencyChartMonitors(data.monitors, groupFilter, sortMode);
  const dashboardMonitors = [...data.monitors].sort((left, right) => compareDashboardMonitors(left, right, monitorSort)).slice(0, 10);
  const hasMoreMonitors = data.monitors.length > 10;

  return (
    <div className="space-y-6">
      <div className="page-header-block">
        <h1 className="page-heading">{t("appTitle")}</h1>
        <p className="page-description max-w-3xl">{t("appSubtitle")}</p>
      </div>
      <div className="dashboard-metrics-grid">
        <OverallHealthCard
          averageP95LatencyMs={data.summary.averageP95LatencyMs}
          averageSuccessRate={data.summary.averageSuccessRate}
        />
        <MetricCard
          className="dashboard-metrics-grid__small"
          title={t("metricMonitors")}
          value={data.summary.totalMonitors}
          description={t("metricMonitorsHint").replace("{count}", String(uniqueGroupCount))}
          to="/monitors"
        />
        <MetricCard
          className="dashboard-metrics-grid__small"
          title={t("metricDegraded")}
          value={data.summary.degradedMonitors}
          description={t("metricDegradedHint")}
          to="/monitors?status=degraded"
        />
        <MetricCard
          className="dashboard-metrics-grid__small"
          title={t("metricAvgSuccess")}
          value={data.summary.averageSuccessRate}
          description={t("metricAvgSuccessHint")}
          suffix="%"
        />
        <MetricCard
          className="dashboard-metrics-grid__small"
          title={t("metricAvgP95")}
          value={data.summary.averageP95LatencyMs}
          description={t("metricAvgP95Hint")}
          suffix="ms"
        />
      </div>
      <DashboardLiveBoardRail boards={data.liveBoards} />
      <Card className="surface-card">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="page-title text-lg font-semibold">{t("latencyFocus")}</h2>
            <p className="page-subtitle text-sm">{t("latencySubtitle")}</p>
          </div>
          <Space wrap size="small">
            <Select
              value={groupFilter}
              onChange={setGroupFilter}
              options={groupOptions}
              className="min-w-[150px]"
              aria-label={t("latencyGroupFilter")}
            />
            <Select
              value={sortMode}
              onChange={(value) => setSortMode(value as LatencySortMode)}
              options={[
                { label: t("sortP95HighToLow"), value: "p95-desc" },
                { label: t("sortP95LowToHigh"), value: "p95-asc" },
                { label: t("sortNameAZ"), value: "name-asc" },
                { label: t("sortSuccessHighToLow"), value: "success-desc" }
              ]}
              className="min-w-[190px]"
              aria-label={t("latencySort")}
            />
          </Space>
        </div>
        <LatencyChart monitors={chartMonitors} />
      </Card>
      <Card className="surface-card">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div />
          {hasMoreMonitors ? (
            <Link to="/monitors">
              <Button className="dashboard-more-button" type="text">
                {t("viewMore")}
              </Button>
            </Link>
          ) : null}
        </div>
        <Table
          className="dashboard-monitors-table"
          dataSource={dashboardMonitors}
          pagination={false}
          rowKey="id"
          tableLayout="fixed"
          columns={[
            {
              title: t("monitor"),
              dataIndex: "name",
              width: 320,
              render: (_, record) => (
                <Link className="dashboard-table-link" title={record.name} to={`/monitors/${record.id}`}>
                  <Typography.Text className="dashboard-table-text-ellipsis">{record.name}</Typography.Text>
                </Link>
              )
            },
            {
              title: t("group"),
              dataIndex: "groupName",
              width: 150,
              render: (value: string) => (
                <Typography.Text className="dashboard-table-text-ellipsis" title={value}>
                  {value}
                </Typography.Text>
              )
            },
            {
              title: (
                <button
                  className="dashboard-table-sort"
                  type="button"
                  onClick={() => setMonitorSort(nextMonitorSortState("status", monitorSort))}
                >
                  <span>{t("status")}</span>
                  {renderSortIcon("status", monitorSort)}
                </button>
              ),
              width: 140,
              render: (_, record) => <StatusBadge status={record.displayStatus ?? record.latestStatus} />
            },
            {
              title: (
                <button
                  className="dashboard-table-sort"
                  type="button"
                  onClick={() => setMonitorSort(nextMonitorSortState("successRate", monitorSort))}
                >
                  <span>{t("successRate")}</span>
                  {renderSortIcon("successRate", monitorSort)}
                </button>
              ),
              width: 128,
              dataIndex: "successRate",
              render: (value) => `${value}%`
            },
            {
              title: (
                <button
                  className="dashboard-table-sort"
                  type="button"
                  onClick={() => setMonitorSort(nextMonitorSortState("p95", monitorSort))}
                >
                  <span>{t("p95")}</span>
                  {renderSortIcon("p95", monitorSort)}
                </button>
              ),
              width: 120,
              dataIndex: "p95LatencyMs",
              render: (value) => `${value} ms`
            }
          ]}
        />
      </Card>
    </div>
  );
}

function nextMonitorSortState(field: MonitorSortField, current: { field: MonitorSortField; direction: SortDirection }) {
  if (current.field === field) {
    return {
      field,
      direction: current.direction === "desc" ? ("asc" as const) : ("desc" as const)
    };
  }

  return {
    field,
    direction: "desc" as const
  };
}

function renderSortIcon(field: MonitorSortField, current: { field: MonitorSortField; direction: SortDirection }) {
  const active = current.field === field;
  const icon = current.direction === "desc" ? <DownOutlined /> : <UpOutlined />;

  return (
    <span
      aria-hidden="true"
      className={`dashboard-table-sort__icon ${active ? "dashboard-table-sort__icon--active" : ""}`}
    >
      {icon}
    </span>
  );
}

function compareDashboardMonitors(
  left: DashboardData["monitors"][number],
  right: DashboardData["monitors"][number],
  sort: { field: MonitorSortField; direction: SortDirection }
) {
  const statusComparison = compareByStatus(left, right, sort.field === "status" ? sort.direction : "desc");
  if (statusComparison !== 0) {
    return statusComparison;
  }

  const successComparison = compareByNumber(left.successRate, right.successRate, sort.field === "successRate" ? sort.direction : "desc");
  if (successComparison !== 0) {
    return successComparison;
  }

  const p95Comparison = compareByNumber(left.p95LatencyMs, right.p95LatencyMs, sort.field === "p95" ? sort.direction : "desc");
  if (p95Comparison !== 0) {
    return p95Comparison;
  }

  return left.name.localeCompare(right.name);
}

function compareByStatus(
  left: DashboardData["monitors"][number],
  right: DashboardData["monitors"][number],
  direction: SortDirection
) {
  const leftRank = dashboardStatusRank(left.displayStatus ?? left.latestStatus);
  const rightRank = dashboardStatusRank(right.displayStatus ?? right.latestStatus);
  return direction === "desc" ? leftRank - rightRank : rightRank - leftRank;
}

function dashboardStatusRank(status: string) {
  switch (status) {
    case "failure":
      return 0;
    case "warning":
      return 1;
    case "unknown":
      return 2;
    case "success":
    default:
      return 3;
  }
}

function compareByNumber(left: number, right: number, direction: SortDirection) {
  return direction === "desc" ? right - left : left - right;
}
