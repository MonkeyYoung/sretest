import { requestJson } from "./http";
import type { DashboardData, MonitorCreateInput, MonitorDetail, MonitorUpdateInput } from "../types/monitors";

const MONITOR_MUTATION_TIMEOUT_MS = 15000;
const MONITOR_READ_TIMEOUT_MS = 10000;

export async function fetchDashboard() {
  return requestJson<DashboardData>("/api/dashboard", {
    timeoutMs: MONITOR_READ_TIMEOUT_MS
  });
}

export async function fetchMonitors() {
  return requestJson<DashboardData["monitors"]>("/api/monitors", {
    timeoutMs: MONITOR_READ_TIMEOUT_MS
  });
}

export async function fetchMonitorDetail(
  id: string,
  page = 1,
  pageSize = 10,
  sortBy: "startedAt" | "durationMs" = "startedAt",
  sortDirection: "asc" | "desc" = "desc"
) {
  return requestJson<MonitorDetail>(
    `/api/monitors/${id}?page=${page}&pageSize=${pageSize}&sortBy=${sortBy}&sortDirection=${sortDirection}`,
    {
      timeoutMs: MONITOR_READ_TIMEOUT_MS
    }
  );
}

export async function createMonitor(payload: MonitorCreateInput) {
  return requestJson<MonitorDetail>("/api/monitors", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: MONITOR_MUTATION_TIMEOUT_MS
  });
}

export async function updateMonitor(id: string, payload: MonitorUpdateInput) {
  return requestJson<MonitorDetail>(`/api/monitors/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
    timeoutMs: MONITOR_MUTATION_TIMEOUT_MS
  });
}

export async function updateMonitorEnabled(id: string, enabled: boolean) {
  return requestJson<MonitorDetail>(`/api/monitors/${id}/${enabled ? "enable" : "disable"}`, {
    method: "POST",
    timeoutMs: MONITOR_MUTATION_TIMEOUT_MS
  });
}

export async function deleteMonitors(ids: string[]) {
  await Promise.all(
    ids.map((id) =>
      requestJson<void>(`/api/monitors/${id}`, {
        method: "DELETE"
      })
    )
  );
}
