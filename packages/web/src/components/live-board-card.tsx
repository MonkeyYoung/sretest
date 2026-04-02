import { LoadingOutlined } from "@ant-design/icons";
import { Card } from "antd";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useAppPreferences } from "../context/app-provider";
import { LiveBoardRing } from "./live-board-ring";

type LiveBoardStatus = "success" | "failure" | "warning" | "unknown" | "disabled";

type Metrics = {
  successRate: number;
  averageLatencyMs: number;
  p95LatencyMs: number;
};

type Props = {
  addressLine?: string | null;
  durationMs?: number | null;
  errorMessage?: string | null;
  intervalSeconds: number;
  metrics?: Metrics;
  onRefreshDue?: () => Promise<void> | void;
  startedAt: string | null;
  status: LiveBoardStatus;
  subtitle: string;
  title: string;
  action?: ReactNode;
  onClick?: () => void;
};

export function LiveBoardCard({
  addressLine = null,
  durationMs = null,
  errorMessage = null,
  intervalSeconds,
  metrics,
  onRefreshDue,
  startedAt,
  status,
  subtitle,
  title,
  action,
  onClick
}: Props) {
  const { t } = useAppPreferences();
  const now = useCurrentTime();
  const progress = calculateProgress(startedAt, intervalSeconds, now);
  const [refreshing, setRefreshing] = useState(false);
  const statusLabel =
    status === "success"
      ? t("boardStatusSuccess")
      : status === "disabled"
        ? t("monitorStatusDisabled")
      : status === "warning"
        ? t("boardStatusWarning")
        : status === "failure"
          ? t("boardStatusFailure")
          : t("boardStatusUnknown");

  useEffect(() => {
    if (!onRefreshDue || !startedAt || intervalSeconds <= 0) {
      return;
    }

    const startedAtMs = Date.parse(startedAt);
    if (Number.isNaN(startedAtMs)) {
      return;
    }

    const intervalMs = intervalSeconds * 1000;
    const elapsedMs = Math.max(0, Date.now() - startedAtMs);
    const firstDelayMs = intervalMs - (elapsedMs % intervalMs || intervalMs);
    let cancelled = false;
    let timer: number | null = null;

    const schedule = (delayMs: number) => {
      timer = window.setTimeout(async () => {
        if (cancelled) {
          return;
        }

        try {
          setRefreshing(true);
          await onRefreshDue();
        } catch {
          // Keep the ring timer alive even if one refresh attempt fails.
        } finally {
          setRefreshing(false);
        }
        if (!cancelled) {
          schedule(intervalMs);
        }
      }, delayMs);
    };

    schedule(firstDelayMs <= 0 ? intervalMs : firstDelayMs);

    return () => {
      cancelled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [intervalSeconds, onRefreshDue, startedAt]);

  return (
    <Card
      className={`surface-card live-board-card live-board-card--${status} ${onClick ? "live-board-card--clickable" : ""}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div className="live-board-card__header">
        <div className="min-w-0">
          <div className="page-eyebrow live-board-card__subtitle" title={subtitle}>
            {subtitle}
          </div>
          {addressLine ? (
            <div className="live-board-card__address" title={addressLine}>
              {addressLine}
            </div>
          ) : null}
          <h3 className="live-board-card__title">{title}</h3>
        </div>
        <div className="live-board-card__header-side">
          {action ? <div onClick={(event) => event.stopPropagation()}>{action}</div> : null}
          <LiveBoardRing progress={progress} status={status} />
        </div>
      </div>
      <div className="live-board-card__body">
        <div className="live-board-card__status">{statusLabel}</div>
        <div className="live-board-card__meta">
          {durationMs !== null ? <span className="live-board-card__pill">{durationMs} ms</span> : null}
          {metrics ? (
            <>
              <span className="live-board-card__pill">{metrics.successRate}% {t("boardMetricSuccessRate")}</span>
              <span className="live-board-card__pill">{metrics.averageLatencyMs} ms {t("boardMetricAvgLatency")}</span>
              <span className="live-board-card__pill">P95 {metrics.p95LatencyMs} ms</span>
            </>
          ) : null}
        </div>
        <div
          aria-hidden={!refreshing}
          className={`live-board-card__refreshing live-board-card__refreshing--body ${
            refreshing ? "live-board-card__refreshing--visible" : ""
          }`}
          title={refreshing ? t("refreshing") : undefined}
        >
          {refreshing ? (
            <LoadingOutlined />
          ) : null}
        </div>
        {startedAt ? (
          <p className="live-board-card__detail">{t("boardStartedAt")} {new Date(startedAt).toLocaleString()}</p>
        ) : null}
        {errorMessage ? (
          <p className="live-board-card__error" title={errorMessage}>
            {errorMessage}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function useCurrentTime() {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 100);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  return now;
}

function calculateProgress(startedAt: string | null, intervalSeconds: number, now: number) {
  if (!startedAt || !intervalSeconds) {
    return 0;
  }

  const startedAtMs = Date.parse(startedAt);
  if (Number.isNaN(startedAtMs)) {
    return 0;
  }

  const intervalMs = intervalSeconds * 1000;
  const elapsedMs = Math.max(0, now - startedAtMs);
  return (elapsedMs % intervalMs) / intervalMs;
}
