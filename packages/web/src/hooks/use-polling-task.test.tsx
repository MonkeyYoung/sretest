import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePollingTask } from "./use-polling-task";

function TestComponent({
  task,
  dependency
}: {
  task: () => Promise<void> | void;
  dependency: string;
}) {
  usePollingTask(task, [dependency]);
  return null;
}

describe("usePollingTask", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs immediately and then keeps polling on an interval", async () => {
    vi.useFakeTimers();
    const task = vi.fn();

    render(<TestComponent task={task} dependency="catalog" />);

    expect(task).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(task).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(5000);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("restarts polling when dependencies change", async () => {
    vi.useFakeTimers();
    const task = vi.fn();

    const { rerender } = render(<TestComponent task={task} dependency="catalog" />);

    expect(task).toHaveBeenCalledTimes(1);

    rerender(<TestComponent task={task} dependency="identity" />);
    expect(task).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(5000);
    expect(task).toHaveBeenCalledTimes(3);
  });
});
