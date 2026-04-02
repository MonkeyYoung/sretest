import { requestJson } from "./http";
import type { AuthResponse } from "../types/auth";

export async function fetchCurrentUser() {
  return requestJson<AuthResponse>("/api/auth/me", {
    suppressUnauthorizedEvent: true,
    suppressGlobalErrorEvent: true
  });
}

export async function login(payload: { username: string; password: string }) {
  return requestJson<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: 5000,
    suppressUnauthorizedEvent: true,
    suppressGlobalErrorEvent: true
  });
}

export async function logout() {
  return requestJson<void>("/api/auth/logout", {
    method: "POST"
  });
}
