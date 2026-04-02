import { useAppPreferences } from "../context/app-provider";
import { useLayoutEffect, useRef } from "react";

type LiveBoardRingStatus = "success" | "failure" | "warning" | "unknown" | "disabled";

type Props = {
  progress: number;
  status: LiveBoardRingStatus;
};

const SIZE = 104;
const STROKE_WIDTH = 10;
const RADIUS = (SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const ringPalette: Record<LiveBoardRingStatus, { stroke: string; glow: string; tone: string }> = {
  success: {
    stroke: "#116f76",
    glow: "#dff1ec",
    tone: "success"
  },
  failure: {
    stroke: "#dd675b",
    glow: "#f8ddd7",
    tone: "failure"
  },
  warning: {
    stroke: "#b88a2f",
    glow: "#f3e7c5",
    tone: "warning"
  },
  disabled: {
    stroke: "#8190a6",
    glow: "#e6ebf2",
    tone: "neutral"
  },
  unknown: {
    stroke: "#728097",
    glow: "#eef1f4",
    tone: "neutral"
  }
};

export function LiveBoardRing({ progress, status }: Props) {
  const { t } = useAppPreferences();
  const clampedProgress = clamp(progress, 0, 1);
  const palette = ringPalette[status];
  const dashOffset = CIRCUMFERENCE * (1 - clampedProgress);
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
  const previousProgressRef = useRef(clampedProgress);
  const isWrapping = clampedProgress < previousProgressRef.current;

  useLayoutEffect(() => {
    previousProgressRef.current = clampedProgress;
  }, [clampedProgress]);

  return (
    <div
      className={`live-board-ring live-board-ring--${status} ${isWrapping ? "live-board-ring--wrapping" : ""}`}
      data-progress={formatProgress(clampedProgress)}
      data-status={status}
      data-testid="live-board-ring"
      data-tone={palette.tone}
    >
      <svg aria-hidden="true" className="live-board-ring__svg" viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <circle
          className="live-board-ring__track"
          cx={SIZE / 2}
          cy={SIZE / 2}
          fill="none"
          r={RADIUS}
          strokeWidth={STROKE_WIDTH}
        />
        <circle
          className="live-board-ring__progress"
          cx={SIZE / 2}
          cy={SIZE / 2}
          fill="none"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          strokeWidth={STROKE_WIDTH}
        />
      </svg>
      <div className="live-board-ring__center">
        <span className="live-board-ring__status">{statusLabel}</span>
      </div>
      <span className="sr-only">{`${statusLabel} ${Math.round(clampedProgress * 100)}%`}</span>
      <style>{`.live-board-ring--${status} .live-board-ring__progress { stroke: ${palette.stroke}; }`}</style>
      <style>{`.live-board-ring--${status} .live-board-ring__track { stroke: ${palette.glow}; }`}</style>
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatProgress(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/0+$/, "").replace(/\.$/, "");
}
