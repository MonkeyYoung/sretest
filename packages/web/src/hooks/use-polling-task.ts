import { useEffect, useEffectEvent } from "react";

export const DEFAULT_POLLING_INTERVAL_MS = 5000;

export function usePollingTask(task: () => Promise<void> | void, dependencies: readonly unknown[]) {
  const runTask = useEffectEvent(task);

  useEffect(() => {
    void runTask();

    const intervalId = window.setInterval(() => {
      void runTask();
    }, DEFAULT_POLLING_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, dependencies);
}
