import { Alert, Button, Card, Input, Select, Space, Spin, Table } from "antd";
import { useEffect, useMemo, useState } from "react";
import { AppPagination } from "../components/app-pagination";
import { useAppPreferences } from "../context/app-provider";
import { fetchAuditLogs } from "../services/audit";
import type { AuditLog } from "../types/audit";

export function AuditLogsPage() {
  const { t } = useAppPreferences();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchValue, setSearchValue] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<AuditLog["outcome"] | "all">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    fetchAuditLogs()
      .then((response) => setLogs(response.logs))
      .catch((value: Error) => setError(value.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    setPage(1);
  }, [outcomeFilter, searchValue]);

  const filteredLogs = useMemo(() => {
    const keyword = searchValue.trim().toLowerCase();

    return logs.filter((log) => {
      const matchesOutcome = outcomeFilter === "all" ? true : log.outcome === outcomeFilter;
      const matchesKeyword = keyword
        ? [log.username, log.action, log.target, JSON.stringify(log.details ?? {})]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(keyword))
        : true;

      return matchesOutcome && matchesKeyword;
    });
  }, [logs, outcomeFilter, searchValue]);

  const pagedLogs = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return filteredLogs.slice(startIndex, startIndex + pageSize);
  }, [filteredLogs, page, pageSize]);

  if (loading) {
    return <Spin size="large" />;
  }

  if (error) {
    return <Alert type="error" message={error} />;
  }

  return (
    <div className="space-y-6">
      <div className="page-header-block">
        <h1 className="page-heading">{t("auditLogsTitle")}</h1>
        <p className="page-description">{t("auditLogsSubtitle")}</p>
      </div>

      <Card className="surface-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Space wrap>
            <Input
              allowClear
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder={t("searchAuditLogsPlaceholder")}
              aria-label={t("search")}
              className="w-[280px]"
            />
            <Select
              value={outcomeFilter}
              onChange={(value) => setOutcomeFilter(value)}
              options={[
                { value: "all", label: t("allOutcomes") },
                { value: "success", label: t("outcomeSuccessLabel") },
                { value: "failure", label: t("outcomeFailureLabel") },
                { value: "blocked", label: t("outcomeBlockedLabel") }
              ]}
              aria-label={t("filterOutcome")}
              className="min-w-[168px]"
            />
          </Space>
          <Button onClick={() => exportAuditLogs(filteredLogs, t("exportCsv"))}>{t("exportCsv")}</Button>
        </div>
        <Table
          rowKey="id"
          dataSource={pagedLogs}
          pagination={false}
          columns={[
            {
              title: t("time"),
              dataIndex: "createdAt",
              render: (value: string) => new Date(value).toLocaleString()
            },
            {
              title: t("actor"),
              dataIndex: "username",
              render: (value: string | undefined) => value ?? "-"
            },
            {
              title: t("auditAction"),
              dataIndex: "action"
            },
            {
              title: t("target"),
              dataIndex: "target",
              render: (value: string | undefined) => value ?? "-"
            },
            {
              title: t("outcome"),
              dataIndex: "outcome"
            },
            {
              title: t("details"),
              dataIndex: "details",
              render: (value: Record<string, unknown> | undefined) =>
                value ? JSON.stringify(value) : "-"
            }
          ]}
        />
        {filteredLogs.length > pageSize ? (
          <div className="pt-4">
            <AppPagination
              align="end"
              current={page}
              pageSize={pageSize}
              total={filteredLogs.length}
              onChange={(nextPage, nextPageSize) => {
                setPage(nextPage);
                if (nextPageSize !== pageSize) {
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

function exportAuditLogs(logs: AuditLog[], buttonLabel: string) {
  const rows = [
    ["time", "actor", "action", "target", "outcome", "details"],
    ...logs.map((log) => [
      log.createdAt,
      log.username ?? "",
      log.action,
      log.target ?? "",
      log.outcome,
      JSON.stringify(log.details ?? {})
    ])
  ];
  const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${buttonLabel.replace(/\s+/g, "-").toLowerCase()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string) {
  return `"${value.replaceAll("\"", "\"\"")}"`;
}
