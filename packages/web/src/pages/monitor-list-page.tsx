import { Alert, App, Button, Card, Select, Space, Spin, Table, Tooltip, Typography } from "antd";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { StatusBadge } from "../components/status-badge";
import { useAppPreferences } from "../context/app-provider";
import { useAuth } from "../context/auth-provider";
import { usePollingTask } from "../hooks/use-polling-task";
import { fetchMonitors, updateMonitorEnabled } from "../services/monitors";
import { showErrorToast, showSuccessToast } from "../services/toast";
import type { MonitorSummary } from "../types/monitors";

export function MonitorListPage() {
  const { message } = App.useApp();
  const [monitors, setMonitors] = useState<MonitorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useAppPreferences();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const monitorLimitReached = monitors.length >= 200;
  const statusFilter = searchParams.get("status") ?? "all";
  const groupFilter = searchParams.get("group") ?? "all";
  const sortMode = searchParams.get("sort") ?? "none";

  const loadMonitors = () => {
    fetchMonitors()
      .then((data) => setMonitors(data))
      .catch((value: Error) => setError(value.message))
      .finally(() => setLoading(false));
  };

  usePollingTask(loadMonitors, []);

  const handleToggleEnabled = async (record: MonitorSummary) => {
    try {
      await updateMonitorEnabled(record.id, !record.enabled);
      showSuccessToast(message, record.enabled ? t("monitorDisabled") : t("monitorEnabled"));
      loadMonitors();
    } catch (value) {
      showErrorToast(message, value instanceof Error ? value.message : t("updateMonitorFailed"));
    }
  };

  const groupOptions = useMemo(
    () => [
      { label: t("allGroups"), value: "all" },
      ...Array.from(new Set(monitors.map((item) => item.groupName)))
        .sort((left, right) => left.localeCompare(right))
        .map((groupName) => ({ label: groupName, value: groupName }))
    ],
    [monitors, t]
  );

  const filteredMonitors = useMemo(() => {
    const next = monitors.filter((monitor) => {
      if (groupFilter !== "all" && monitor.groupName !== groupFilter) {
        return false;
      }

      if (statusFilter === "all") {
        return true;
      }

      if (statusFilter === "degraded") {
        const displayStatus = monitor.displayStatus ?? monitor.latestStatus;
        return displayStatus === "failure" || displayStatus === "warning";
      }

      return (monitor.displayStatus ?? monitor.latestStatus) === statusFilter;
    });

    const sorted = [...next];
    if (sortMode === "avg-desc") {
      sorted.sort((left, right) => right.averageLatencyMs - left.averageLatencyMs);
    } else if (sortMode === "avg-asc") {
      sorted.sort((left, right) => left.averageLatencyMs - right.averageLatencyMs);
    } else if (sortMode === "p95-desc") {
      sorted.sort((left, right) => right.p95LatencyMs - left.p95LatencyMs);
    } else if (sortMode === "p95-asc") {
      sorted.sort((left, right) => left.p95LatencyMs - right.p95LatencyMs);
    }

    return sorted;
  }, [groupFilter, monitors, sortMode, statusFilter]);

  const setFilter = (key: string, value: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (!value || value === "all" || value === "none") {
      nextParams.delete(key);
    } else {
      nextParams.set(key, value);
    }
    setSearchParams(nextParams);
  };

  if (loading) {
    return <Spin size="large" />;
  }

  if (error) {
    return <Alert type="error" message={error} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="page-header-block !mb-0">
          <h1 className="page-heading">{t("monitorListTitle")}</h1>
          <p className="page-description">{t("monitorListSubtitle")}</p>
        </div>
        {isAdmin ? (
          <Link to="/config">
            <Button
              data-testid="monitor-list-create"
              disabled={monitorLimitReached}
              title={monitorLimitReached ? t("monitorLimitReached") : undefined}
              type="primary"
            >
              {t("formCreateMonitor")}
            </Button>
          </Link>
        ) : null}
      </div>
      <Card className="surface-card">
        <div className="mb-3 flex items-center justify-between">
          <Space wrap size="small">
            <Select
              aria-label={t("monitorStatusFilter")}
              className="min-w-[150px]"
              value={statusFilter}
              onChange={(value) => setFilter("status", value)}
              options={[
                { label: t("monitorStatusAll"), value: "all" },
                { label: t("monitorStatusDegraded"), value: "degraded" },
                { label: t("monitorStatusFailure"), value: "failure" },
                { label: t("monitorStatusWarning"), value: "warning" },
                { label: t("monitorStatusSuccess"), value: "success" },
                { label: t("monitorStatusDisabled"), value: "disabled" },
                { label: t("monitorStatusUnknown"), value: "unknown" }
              ]}
            />
            <Select
              aria-label={t("monitorGroupFilter")}
              className="min-w-[150px]"
              value={groupFilter}
              onChange={(value) => setFilter("group", value)}
              options={groupOptions}
            />
            <Select
              aria-label={t("monitorSort")}
              className="min-w-[190px]"
              value={sortMode}
              onChange={(value) => setFilter("sort", value)}
              options={[
                { label: t("sortNone"), value: "none" },
                { label: t("sortAvgLatencyHighToLow"), value: "avg-desc" },
                { label: t("sortAvgLatencyLowToHigh"), value: "avg-asc" },
                { label: t("sortP95HighToLow"), value: "p95-desc" },
                { label: t("sortP95LowToHigh"), value: "p95-asc" }
              ]}
            />
          </Space>
        </div>
        <Table
          className="monitor-list-table"
          rowKey="id"
          dataSource={filteredMonitors}
          rowClassName={(_, index) => (index % 2 === 0 ? "app-table-row--odd" : "app-table-row--even")}
          columns={[
            {
              title: t("monitor"),
              dataIndex: "name",
              render: (_, record) => <Link to={`/monitors/${record.id}`}>{record.name}</Link>
            },
            {
              title: t("group"),
              dataIndex: "groupName"
            },
            {
              title: t("address"),
              dataIndex: "address",
              width: 320,
              ellipsis: true,
              render: (value: string | undefined) =>
                value ? (
                  <Tooltip title={value}>
                    <Typography.Text className="monitor-url-cell">{value}</Typography.Text>
                  </Tooltip>
                ) : (
                  "-"
                )
            },
            {
              title: t("status"),
              render: (_, record) => <StatusBadge status={record.displayStatus ?? record.latestStatus} />
            },
            {
              title: t("avgLatency"),
              dataIndex: "averageLatencyMs",
              render: (value) => `${value} ms`
            },
            {
              title: `${t("p95")} latency`,
              dataIndex: "p95LatencyMs",
              render: (value) => `${value} ms`
            },
            ...(isAdmin
              ? [
                  {
                    title: t("actions"),
                    key: "actions",
                    render: (_: unknown, record: MonitorSummary) => (
                      <Space>
                        <Link to={`/config/${record.id}`}>
                          <Button className="action-button action-button--edit" size="small">
                            {t("edit")}
                          </Button>
                        </Link>
                        <Button
                          className={record.enabled ? "action-button action-button--edit" : "action-button action-button--delete"}
                          size="small"
                          onClick={() => void handleToggleEnabled(record)}
                        >
                          {record.enabled ? t("disableAction") : t("enableAction")}
                        </Button>
                      </Space>
                    )
                  }
                ]
              : [])
        ]}
      />
      </Card>
    </div>
  );
}
