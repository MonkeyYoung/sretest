import { Card } from "antd";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = {
  title: string;
  value: string | number;
  suffix?: ReactNode;
  to?: string;
  className?: string;
  description?: ReactNode;
};

export function MetricCard({ title, value, suffix, to, className, description }: Props) {
  return (
    <Card className={`surface-card metric-card ${className ?? ""} ${to ? "metric-card--interactive" : ""}`.trim()}>
      <div className="stat-title">{title}</div>
      {to ? (
        <Link className="metric-card__value-link" to={to}>
          <div className="metric-card__value metric-card__value--interactive">
            <span>{value}</span>
            {suffix ? <span className="metric-card__suffix">{suffix}</span> : null}
          </div>
        </Link>
      ) : (
        <div className="metric-card__value">
          <span>{value}</span>
          {suffix ? <span className="metric-card__suffix">{suffix}</span> : null}
        </div>
      )}
      {description ? <p className="metric-card__description">{description}</p> : null}
    </Card>
  );
}
