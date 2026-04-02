import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { LiveBoardCard } from "./live-board-card";

describe("LiveBoardCard", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders a success card with a green ring", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:05:00.000Z"));

    renderWithProviders(
      <LiveBoardCard
        title="Catalog Health"
        subtitle="Monitor catalog-api"
        status="success"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={600}
        durationMs={35}
        metrics={{
          successRate: 99,
          averageLatencyMs: 120,
          p95LatencyMs: 210
        }}
      />
    );

    expect(screen.getByText("成功", { selector: ".live-board-card__status" })).toBeInTheDocument();
    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-status", "success");
    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-tone", "success");
  });

  it("renders a failure card with a red ring", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:05:00.000Z"));

    renderWithProviders(
      <LiveBoardCard
        title="Redis Port"
        subtitle="TCP cache"
        status="failure"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={600}
        durationMs={70}
        errorMessage="Connection refused"
      />
    );

    expect(screen.getByText("失败", { selector: ".live-board-card__status" })).toBeInTheDocument();
    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-status", "failure");
    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-tone", "failure");
  });

  it("truncates long error text and exposes the full message on hover", () => {
    const errorMessage =
      "Connection refused by upstream health endpoint because the target service is still restarting";

    renderWithProviders(
      <LiveBoardCard
        title="Redis Port"
        subtitle="TCP cache"
        status="failure"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={600}
        errorMessage={errorMessage}
      />
    );

    expect(screen.getByText(errorMessage, { selector: ".live-board-card__error" })).toHaveAttribute(
      "title",
      errorMessage
    );
  });

  it("renders an unknown card with a neutral ring", () => {
    renderWithProviders(
      <LiveBoardCard
        title="Checkout Health"
        subtitle="Monitor checkout-api"
        status="unknown"
        startedAt={null}
        intervalSeconds={60}
      />
    );

    expect(screen.getByText("未知", { selector: ".live-board-card__status" })).toBeInTheDocument();
    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-status", "unknown");
    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-tone", "neutral");
  });

  it("shows about half progress at the midpoint of the interval", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:00:05.000Z"));

    renderWithProviders(
      <LiveBoardCard
        title="Catalog Health"
        subtitle="Monitor catalog-api"
        status="success"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={10}
        durationMs={35}
      />
    );

    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-progress", "0.5");
  });

  it("updates short-interval ring progress within the same second", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:00:00.000Z"));

    renderWithProviders(
      <LiveBoardCard
        title="Fast Probe"
        subtitle="HTTP https://example.com"
        status="failure"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={2}
      />
    );

    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-progress", "0");

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByTestId("live-board-ring")).toHaveAttribute("data-progress", "0.1");
  });

  it("triggers a per-card refresh callback when the interval completes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T04:00:00.000Z"));
    const onRefreshDue = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <LiveBoardCard
        title="Fast Probe"
        subtitle="HTTP https://example.com"
        status="success"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={2}
        onRefreshDue={onRefreshDue}
      />
    );

    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });

    expect(onRefreshDue).toHaveBeenCalledTimes(1);
  });

  it("keeps a fixed refresh slot in the card body", () => {
    renderWithProviders(
      <LiveBoardCard
        title="Catalog Health"
        subtitle="Monitor catalog-api"
        status="success"
        startedAt="2026-03-19T04:00:00.000Z"
        intervalSeconds={600}
      />
    );

    const refreshSlot = document.querySelector(".live-board-card__refreshing--body");
    expect(refreshSlot).not.toBeNull();
    expect(refreshSlot).not.toHaveClass("live-board-card__refreshing--visible");
  });
});

function renderWithProviders(element: ReactElement) {
  return render(<AppProviders>{element}</AppProviders>);
}
