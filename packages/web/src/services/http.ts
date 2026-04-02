const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";
const REQUEST_TIMEOUT_MS = 1500;
type RequestJsonInit = RequestInit & {
  timeoutMs?: number;
  suppressUnauthorizedEvent?: boolean;
  suppressGlobalErrorEvent?: boolean;
};

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function buildApiUrl(baseUrl: string, path: string) {
  if (!baseUrl || baseUrl === "/") {
    return path;
  }

  const normalizedBaseUrl = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizedBaseUrl}${normalizedPath}`;
}

export async function requestJson<T>(path: string, init?: RequestJsonInit): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), init?.timeoutMs ?? REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(buildApiUrl(API_BASE_URL, path), {
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init?.headers
      },
      signal: controller.signal,
      ...init
    });

    if (!response.ok) {
      const errorPayload = await readErrorPayload(response);
      if (response.status === 401 && !init?.suppressUnauthorizedEvent) {
        window.dispatchEvent(new Event("apitest:unauthorized"));
      }
      if (!init?.suppressGlobalErrorEvent && response.status >= 400) {
        window.dispatchEvent(
          new CustomEvent("apitest:http-error", {
            detail: {
              status: response.status,
              message: errorPayload.message,
              retryAfterSeconds: errorPayload.retryAfterSeconds
            }
          })
        );
      }
      throw new ApiError(response.status, errorPayload.message);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(408, "Request timed out");
    }

    if (
      error instanceof Error &&
      (error.message === "This operation was aborted" ||
        error.message === "The operation was aborted." ||
        error.message.toLowerCase().includes("aborted"))
    ) {
      throw new ApiError(408, "Request timed out");
    }

    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function readErrorPayload(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const payload = (await response.json()) as { message?: string; retryAfterSeconds?: number };
    return {
      message: payload.message || `Request failed with status ${response.status}`,
      retryAfterSeconds: payload.retryAfterSeconds
    };
  }

  const text = await response.text();
  return {
    message: text || `Request failed with status ${response.status}`
  };
}
