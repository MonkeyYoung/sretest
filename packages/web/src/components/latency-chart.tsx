import ReactECharts from "echarts-for-react";
import { useAppPreferences } from "../context/app-provider";
import type { MonitorSummary } from "../types/monitors";

type Props = {
  monitors: MonitorSummary[];
};

const wrapAxisLabel = (label: string) => {
  const words = label.split(" ");
  if (words.length <= 2) {
    return label;
  }

  const midpoint = Math.ceil(words.length / 2);
  return `${words.slice(0, midpoint).join(" ")}\n${words.slice(midpoint).join(" ")}`;
};

export type LatencySortMode = "p95-desc" | "p95-asc" | "name-asc" | "success-desc";

export function prepareLatencyChartMonitors(
  monitors: MonitorSummary[],
  groupFilter: string,
  sortMode: LatencySortMode
) {
  const filteredMonitors =
    groupFilter === "all" ? monitors : monitors.filter((item) => item.groupName === groupFilter);

  return [...filteredMonitors].sort((left, right) => {
    switch (sortMode) {
      case "p95-asc":
        return left.p95LatencyMs - right.p95LatencyMs;
      case "name-asc":
        return left.name.localeCompare(right.name);
      case "success-desc":
        return right.successRate - left.successRate;
      case "p95-desc":
      default:
        return right.p95LatencyMs - left.p95LatencyMs;
    }
  });
}

export function buildLatencyChartOption(monitors: MonitorSummary[], mode: "dark" | "light") {
  const axisColor = mode === "dark" ? "#94a3b8" : "#475569";
  const splitLineColor = mode === "dark" ? "rgba(148,163,184,0.28)" : "rgba(71,85,105,0.22)";
  const barColor = mode === "dark" ? "#2e8087" : "#116f76";

  return {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis"
    },
    grid: {
      left: 64,
      right: 24,
      top: 24,
      bottom: 80
    },
    xAxis: {
      type: "category",
      data: monitors.map((item) => item.name),
      axisLabel: {
        color: axisColor,
        rotate: 0,
        interval: 0,
        margin: 18,
        formatter: wrapAxisLabel
      },
      axisLine: {
        lineStyle: {
          color: splitLineColor
        }
      }
    },
    yAxis: {
      type: "value",
      splitLine: {
        lineStyle: {
          color: splitLineColor
        }
      },
      axisLabel: {
        color: axisColor,
        margin: 12,
        formatter: (value: number) => `${value} ms`
      }
    },
    series: [
      {
        type: "bar",
        data: monitors.map((item) => item.p95LatencyMs),
        itemStyle: {
          color: barColor
        },
        barWidth: 26
      }
    ]
  };
}

export function LatencyChart({ monitors }: Props) {
  const { theme } = useAppPreferences();
  const chartWidth = Math.max(640, monitors.length * 92);

  return (
    <div className="latency-chart-scroll">
      <ReactECharts
        style={{ height: 290, minWidth: chartWidth }}
        option={buildLatencyChartOption(monitors, theme)}
      />
    </div>
  );
}
