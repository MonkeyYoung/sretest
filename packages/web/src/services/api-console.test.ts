import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { executeApiConsoleRequest } from "./api-console";

describe("executeApiConsoleRequest", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("sends api console requests through the backend proxy endpoint", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          kind: "http",
          status: 201,
          statusText: "Created",
          durationMs: 42,
          ok: true,
          headers: {
            "content-type": "application/json",
            "x-request-id": "abc"
          },
          bodyText: '{"status":"ok"}'
        }),
        {
          status: 200,
          statusText: "OK",
          headers: {
            "content-type": "application/json"
          }
        }
      )
    );

    const result = await executeApiConsoleRequest({
      method: "POST",
      url: "https://example.com/hooks",
      headersText: '{"Authorization":"Bearer test"}',
      bodyText: '{"ping":true}'
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/tools/request",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          type: "http",
          method: "POST",
          url: "https://example.com/hooks",
          headers: {
            Authorization: "Bearer test"
          },
          body: '{"ping":true}'
        })
      })
    );
    expect(result.status).toBe(201);
    expect(result.headers["x-request-id"]).toBe("abc");
    expect(result.bodyText).toBe('{"status":"ok"}');
  });

  it("sends tcp api console requests through the backend proxy endpoint", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          kind: "tcp",
          status: 200,
          statusText: "TCP Connected",
          durationMs: 18,
          ok: true,
          headers: {},
          bodyText: "",
          target: "127.0.0.1:6379"
        }),
        {
          status: 200,
          statusText: "OK",
          headers: {
            "content-type": "application/json"
          }
        }
      )
    );

    const result = await executeApiConsoleRequest({
      type: "tcp",
      host: "127.0.0.1",
      port: 6379,
      timeoutMs: 4000
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/tools/request",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          type: "tcp",
          host: "127.0.0.1",
          port: 6379,
          timeoutMs: 4000
        })
      })
    );
    expect(result.kind).toBe("tcp");
    expect(result.target).toBe("127.0.0.1:6379");
    expect(result.statusText).toBe("TCP Connected");
  });
});
