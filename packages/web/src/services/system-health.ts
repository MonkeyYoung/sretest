import { requestJson } from "./http";
import type {
  SystemHealthResponse,
  SystemRequestsResponse,
  SystemSelfCheckResult
} from "../types/system-health";

export function fetchSystemHealth() {
  return requestJson<SystemHealthResponse>("/api/system/health");
}

export function fetchSystemRequests() {
  return requestJson<SystemRequestsResponse>("/api/system/requests");
}

export function runSystemSelfCheck() {
  return requestJson<SystemSelfCheckResult>("/api/system/self-check", {
    method: "POST",
    body: JSON.stringify({})
  });
}
