import { requestJson } from "./http";

export type HttpApiConsoleRequestInput = {
  type?: "http";
  method: string;
  url: string;
  followRedirects?: boolean;
  headersText?: string;
  bodyText?: string;
  timeoutMs?: number;
};

export type TcpApiConsoleRequestInput = {
  type: "tcp";
  host: string;
  port: number;
  timeoutMs?: number;
};

export type ApiConsoleRequestInput = HttpApiConsoleRequestInput | TcpApiConsoleRequestInput;

export type ApiConsoleResponse = {
  kind: "http" | "tcp";
  status: number;
  statusText: string;
  durationMs: number;
  ok: boolean;
  headers: Record<string, string>;
  bodyText: string;
  target?: string;
};

export type ApiConsoleHistoryEntry = {
  id: string;
  userId: string;
  type: "http" | "tcp";
  request: Record<string, unknown>;
  response: Record<string, unknown>;
  createdAt: string;
};

export type ApiConsoleHistoryPage = {
  items: ApiConsoleHistoryEntry[];
  page: number;
  pageSize: number;
  total: number;
};

export async function executeApiConsoleRequest(
  input: ApiConsoleRequestInput
): Promise<ApiConsoleResponse> {
  if (input.type === "tcp") {
    return requestJson<ApiConsoleResponse>("/api/tools/request", {
      method: "POST",
      timeoutMs: 15000,
      body: JSON.stringify({
        type: "tcp",
        host: input.host,
        port: input.port,
        timeoutMs: input.timeoutMs
      })
    });
  }

  return requestJson<ApiConsoleResponse>("/api/tools/request", {
      method: "POST",
      timeoutMs: 15000,
      body: JSON.stringify({
        type: "http",
        method: input.method,
        url: input.url,
        followRedirects: input.followRedirects,
        headers: input.headersText?.trim() ? parseHeadersText(input.headersText) : undefined,
        body: shouldSendBody(input.method) && input.bodyText?.trim() ? input.bodyText : undefined,
        timeoutMs: input.timeoutMs
      })
    });
}

export async function fetchApiConsoleHistory(page = 1, pageSize = 5) {
  return requestJson<ApiConsoleHistoryPage>(`/api/tools/history?page=${page}&pageSize=${pageSize}`);
}

function parseHeadersText(value: string) {
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Headers must be valid JSON");
  }

  return Object.fromEntries(
    Object.entries(parsed).map(([key, entryValue]) => [key, String(entryValue)])
  ) as Record<string, string>;
}

function shouldSendBody(method: string) {
  return !["GET", "HEAD"].includes(method.toUpperCase());
}
