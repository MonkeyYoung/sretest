import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApiUrl, requestJson } from "./http";

describe("requestJson", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("throws a readable timeout error when the request is aborted", async () => {
    fetchMock.mockImplementationOnce((_input, init?: RequestInit) => {
      const signal = init?.signal;

      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    });

    const pendingRequest = requestJson("/api/tools/request", {
      method: "POST",
      timeoutMs: 20
    });
    const assertion = expect(pendingRequest).rejects.toThrow("Request timed out");

    await vi.advanceTimersByTimeAsync(25);

    await assertion;
  });

  it("treats aborted type errors as timeout errors too", async () => {
    fetchMock.mockImplementationOnce((_input, init?: RequestInit) => {
      const signal = init?.signal;

      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new TypeError("This operation was aborted"));
        });
      });
    });

    const pendingRequest = requestJson("/api/tools/request", {
      method: "POST",
      timeoutMs: 20
    });
    const assertion = expect(pendingRequest).rejects.toThrow("Request timed out");

    await vi.advanceTimersByTimeAsync(25);

    await assertion;
  });

  it("dispatches an unauthorized event for 401 responses by default", async () => {
    const unauthorizedListener = vi.fn();
    window.addEventListener("apitest:unauthorized", unauthorizedListener);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Authentication required" }), {
        status: 401,
        headers: { "content-type": "application/json" }
      })
    );

    await expect(requestJson("/api/dashboard")).rejects.toThrow("Authentication required");

    expect(unauthorizedListener).toHaveBeenCalledTimes(1);
    window.removeEventListener("apitest:unauthorized", unauthorizedListener);
  });

  it("can suppress the unauthorized event for expected 401 requests", async () => {
    const unauthorizedListener = vi.fn();
    window.addEventListener("apitest:unauthorized", unauthorizedListener);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Authentication required" }), {
        status: 401,
        headers: { "content-type": "application/json" }
      })
    );

    await expect(
      requestJson("/api/auth/me", {
        suppressUnauthorizedEvent: true
      })
    ).rejects.toThrow("Authentication required");

    expect(unauthorizedListener).not.toHaveBeenCalled();
    window.removeEventListener("apitest:unauthorized", unauthorizedListener);
  });

  it("dispatches a global http error event for rate limits", async () => {
    const errorListener = vi.fn();
    window.addEventListener("apitest:http-error", errorListener as EventListener);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Too many requests", retryAfterSeconds: 5 }), {
        status: 429,
        headers: { "content-type": "application/json" }
      })
    );

    await expect(requestJson("/api/tools/request")).rejects.toThrow("Too many requests");

    expect(errorListener).toHaveBeenCalledTimes(1);
    const [event] = errorListener.mock.calls[0];
    expect(event.detail).toEqual(
      expect.objectContaining({
        status: 429,
        message: "Too many requests",
        retryAfterSeconds: 5
      })
    );
    window.removeEventListener("apitest:http-error", errorListener as EventListener);
  });

  it("joins a root api base url without producing a protocol-relative url", () => {
    expect(buildApiUrl("/", "/api/auth/login")).toBe("/api/auth/login");
  });

  it("joins an absolute api base url without duplicating slashes", () => {
    expect(buildApiUrl("http://localhost:4000/", "/api/auth/login")).toBe(
      "http://localhost:4000/api/auth/login"
    );
  });
});
