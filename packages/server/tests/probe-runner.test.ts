import { describe, expect, it } from "vitest";
import { runProbe } from "../src/domain/probe-runner";
import type { MonitorDefinition } from "../src/domain/types";

const monitor: MonitorDefinition = {
  id: "orders",
  name: "Orders API",
  url: "https://example.com/orders/health",
  method: "POST",
  intervalSeconds: 30,
  timeoutMs: 3000,
  headers: {
    Authorization: "Bearer secret-token"
  },
  body: "{\"ping\":true}",
  expectedStatusCodes: [200],
  responseAssertions: [
    {
      type: "json_path_equals",
      path: "data.status",
      expected: "ok"
    }
  ],
  groupName: "commerce"
};

describe("runProbe", () => {
  it("marks a probe successful when the response matches status and assertions", async () => {
    const result = await runProbe(monitor, async () => ({
      statusCode: 200,
      durationMs: 184,
      body: {
        data: {
          status: "ok"
        }
      }
    }));

    expect(result.status).toBe("success");
    expect(result.statusCode).toBe(200);
    expect(result.durationMs).toBe(184);
    expect(result.assertionResults).toEqual([
      {
        path: "data.status",
        expected: "ok",
        actual: "ok",
        passed: true
      }
    ]);
  });

  it("marks a probe as failure when assertions do not match", async () => {
    const result = await runProbe(monitor, async () => ({
      statusCode: 200,
      durationMs: 220,
      body: {
        data: {
          status: "degraded"
        }
      }
    }));

    expect(result.status).toBe("failure");
    expect(result.errorMessage).toContain("Assertion failed");
    expect(result.assertionResults?.[0].passed).toBe(false);
  });

  it("uses the configured timeout as duration when a timeout failure occurs", async () => {
    const result = await runProbe(monitor, async () => {
      throw new Error(`Request timed out after ${monitor.timeoutMs}ms`);
    });

    expect(result.status).toBe("failure");
    expect(result.durationMs).toBe(monitor.timeoutMs);
    expect(result.errorMessage).toContain("timed out");
  });
});
