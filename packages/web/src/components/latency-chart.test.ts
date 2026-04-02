import { describe, expect, it } from "vitest";
import { buildLatencyChartOption, prepareLatencyChartMonitors } from "./latency-chart";

describe("buildLatencyChartOption", () => {
  it("allocates extra label space and wraps long monitor names", () => {
    const option = buildLatencyChartOption([
      {
        id: "m1",
        type: "http" as const,
        name: "Catalog Health API Production",
        address: "https://example.com/catalog",
        groupName: "commerce",
        enabled: true,
        latestStatus: "success",
        successRate: 99,
        averageLatencyMs: 120,
        p95LatencyMs: 260,
        totalChecks: 42
      }
    ], "dark");

    expect(option.grid?.bottom).toBeGreaterThanOrEqual(72);
    expect(option.xAxis?.axisLabel?.rotate).toBe(0);
    const formatter = option.xAxis?.axisLabel?.formatter;
    expect(typeof formatter).toBe("function");
    expect(formatter?.("Catalog Health API Production")).toContain("\n");
  });

  it("reserves enough left axis space for millisecond values", () => {
    const option = buildLatencyChartOption(
      [
        {
          id: "m1",
          type: "http" as const,
          name: "Orders API",
          address: "https://example.com/orders",
          groupName: "commerce",
          enabled: true,
          latestStatus: "success",
          successRate: 99,
          averageLatencyMs: 120,
          p95LatencyMs: 1260,
          totalChecks: 42
        }
      ],
      "dark"
    );

    expect(option.grid?.left).toBeGreaterThanOrEqual(56);
    const formatter = option.yAxis?.axisLabel?.formatter;
    expect(typeof formatter).toBe("function");
    expect(formatter?.(1260)).toContain("1260");
  });

  it("uses the system green palette for latency bars", () => {
    const lightOption = buildLatencyChartOption([], "light");
    const darkOption = buildLatencyChartOption([], "dark");

    expect(lightOption.series?.[0]?.itemStyle?.color).toBe("#116f76");
    expect(darkOption.series?.[0]?.itemStyle?.color).toBe("#53b88b");
  });

  it("filters and sorts monitors for latency focus controls", () => {
    const monitors = [
      {
        id: "m1",
        type: "http" as const,
        name: "Catalog Health",
        address: "https://example.com/catalog",
        groupName: "commerce",
        enabled: true,
        latestStatus: "success" as const,
        successRate: 99,
        averageLatencyMs: 120,
        p95LatencyMs: 260,
        totalChecks: 42
      },
      {
        id: "m2",
        type: "http" as const,
        name: "Identity Session",
        address: "https://example.com/identity",
        groupName: "platform",
        enabled: true,
        latestStatus: "failure" as const,
        successRate: 80,
        averageLatencyMs: 220,
        p95LatencyMs: 160,
        totalChecks: 24
      },
      {
        id: "m3",
        type: "http" as const,
        name: "Billing Health",
        address: "https://example.com/billing",
        groupName: "commerce",
        enabled: true,
        latestStatus: "success" as const,
        successRate: 95,
        averageLatencyMs: 140,
        p95LatencyMs: 310,
        totalChecks: 30
      }
    ];

    expect(prepareLatencyChartMonitors(monitors, "commerce", "p95-desc").map((item) => item.id)).toEqual([
      "m3",
      "m1"
    ]);
    expect(prepareLatencyChartMonitors(monitors, "all", "name-asc").map((item) => item.name)).toEqual([
      "Billing Health",
      "Catalog Health",
      "Identity Session"
    ]);
  });
});
