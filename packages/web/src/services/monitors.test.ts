import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMonitor, deleteMonitors, fetchDashboard } from "./monitors";
import { ApiError } from "./http";

describe("monitor services", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads dashboard data from the server", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          summary: {
            totalMonitors: 1,
            degradedMonitors: 0,
            averageSuccessRate: 100,
            averageP95LatencyMs: 120
          },
          monitors: [{ id: "catalog-api", type: "http", address: "https://example.com/catalog/health", name: "Catalog Health" }]
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    );

    const dashboard = await fetchDashboard();

    expect(dashboard.summary.totalMonitors).toBe(1);
    expect(dashboard.monitors[0]).toEqual(expect.objectContaining({ id: "catalog-api", name: "Catalog Health" }));
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        timeoutMs: 10000
      })
    );
  });

  it("surfaces duplicate-name errors from the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Monitor name already exists" }), {
        status: 409,
        headers: {
          "Content-Type": "application/json"
        }
      })
    );

    await expect(
      createMonitor({
        type: "http",
        name: "Billing Health",
        groupName: "payments",
        url: "https://billing.internal/health",
        method: "GET",
        intervalSeconds: 60,
        timeoutMs: 5000,
        expectedStatusCodes: [200]
      })
    ).rejects.toEqual(
      expect.objectContaining<ApiError>({
        name: "ApiError",
        status: 409,
        message: "Monitor name already exists"
      })
    );
  });

  it("uses a longer timeout when creating monitors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "slow-monitor",
          name: "Slow Monitor",
          type: "http",
          groupName: "payments",
          address: "https://billing.internal/health",
          url: "https://billing.internal/health",
          method: "GET",
          intervalSeconds: 60,
          timeoutMs: 5000,
          expectedStatusCodes: [200],
          metrics: {
            totalChecks: 0,
            successRate: 0,
            errorRate: 0,
            averageLatencyMs: 0,
            p50LatencyMs: 0,
            p95LatencyMs: 0,
            p99LatencyMs: 0,
            latestStatus: "unknown"
          },
          recentResults: [],
          recentResultsPage: {
            page: 1,
            pageSize: 10,
            total: 0
          }
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    );

    await createMonitor({
      type: "http",
      name: "Slow Monitor",
      groupName: "payments",
      url: "https://billing.internal/health",
      method: "GET",
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatusCodes: [200]
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        timeoutMs: 15000
      })
    );
  });

  it("accepts empty delete responses from the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

    await expect(deleteMonitors(["catalog-api", "identity-api"])).resolves.toBeUndefined();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });
});
