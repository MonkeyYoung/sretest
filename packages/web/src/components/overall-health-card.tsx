import { Card } from "antd";
import { useMemo } from "react";
import { useAppPreferences } from "../context/app-provider";

type Props = {
  averageP95LatencyMs: number;
  averageSuccessRate: number;
};

const DASHBOARD_HEALTH_INTERVAL_SECONDS = 60;

export function OverallHealthCard({ averageP95LatencyMs, averageSuccessRate }: Props) {
  const { t } = useAppPreferences();

  const score = useMemo(
    () => calculateOverallHealthScore(averageSuccessRate, averageP95LatencyMs),
    [averageP95LatencyMs, averageSuccessRate]
  );
  const status = score >= 90 ? "healthy" : score >= 75 ? "attention" : "risk";

  return (
    <Card className={`surface-card overall-health-card overall-health-card--${status}`}>
      <div className="overall-health-card__body">
        <div>
          <div className="page-eyebrow">{t("overallHealth")}</div>
          <h2 className="overall-health-card__value">{score.toFixed(2)}</h2>
          <p className="page-description">{t("overallHealthHint")}</p>
        </div>
        <div
          className={`overall-health-card__ring overall-health-card__ring--${status}`}
          data-interval-seconds={String(DASHBOARD_HEALTH_INTERVAL_SECONDS)}
          data-status={status}
          data-testid="dashboard-health-ring"
          style={{ ["--health-interval-seconds" as string]: `${DASHBOARD_HEALTH_INTERVAL_SECONDS}` }}
        >
          <div className="overall-health-card__ring-center">
            <span>
              {t(
                status === "healthy"
                  ? "overallHealthHealthy"
                  : status === "attention"
                    ? "overallHealthAttention"
                    : "overallHealthRisk"
              )}
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}

function calculateLatencyScore(value: number) {
  if (value <= 200) {
    return 100;
  }

  if (value <= 500) {
    return 85;
  }

  if (value <= 1000) {
    return 65;
  }

  if (value <= 2000) {
    return 40;
  }

  return 20;
}

function calculateOverallHealthScore(successRate: number, p95LatencyMs: number) {
  return successRate * 0.7 + calculateLatencyScore(p95LatencyMs) * 0.3;
}
