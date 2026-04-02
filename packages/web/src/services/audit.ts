import { requestJson } from "./http";
import type { AuditLogResponse } from "../types/audit";

export async function fetchAuditLogs() {
  return requestJson<AuditLogResponse>("/api/audit-logs");
}
