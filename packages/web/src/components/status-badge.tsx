import { Tag } from "antd";
import { useAppPreferences } from "../context/app-provider";

type Props = {
  status: "success" | "failure" | "warning" | "unknown" | "disabled";
};

const statusThemeMap = {
  success: {
    color: "#116f76",
    background: "#e3f3ef",
    borderColor: "#c4e4dc"
  },
  failure: {
    color: "#d15d52",
    background: "#fbe2dc",
    borderColor: "#efbbb0"
  },
  warning: {
    color: "#8b6724",
    background: "#f6edcf",
    borderColor: "#e3cf95"
  },
  disabled: {
    color: "#5f687a",
    background: "#eef1f5",
    borderColor: "#d7dde6"
  },
  unknown: {
    color: "#6B7280",
    background: "#F3F4F6",
    borderColor: "#E5E7EB"
  }
} as const;

const darkStatusThemeMap = {
  success: {
    color: "#8ccfd0",
    background: "rgba(46, 128, 135, 0.18)",
    borderColor: "rgba(76, 153, 159, 0.28)"
  },
  failure: {
    color: "#f08a7d",
    background: "rgba(221, 103, 91, 0.14)",
    borderColor: "rgba(221, 103, 91, 0.24)"
  },
  warning: {
    color: "#e6c978",
    background: "rgba(184, 138, 47, 0.16)",
    borderColor: "rgba(184, 138, 47, 0.28)"
  },
  disabled: {
    color: "#b3bbcb",
    background: "rgba(113, 128, 150, 0.14)",
    borderColor: "rgba(113, 128, 150, 0.24)"
  },
  unknown: {
    color: "#a4afc4",
    background: "rgba(148, 163, 184, 0.12)",
    borderColor: "rgba(148, 163, 184, 0.2)"
  }
} as const;

export function StatusBadge({ status }: Props) {
  const { t, theme } = useAppPreferences();
  const palette = (theme === "dark" ? darkStatusThemeMap : statusThemeMap)[status];
  const label =
    status === "success"
      ? t("monitorStatusSuccess")
      : status === "disabled"
        ? t("monitorStatusDisabled")
      : status === "warning"
        ? t("monitorStatusWarning")
        : status === "failure"
          ? t("monitorStatusFailure")
          : t("monitorStatusUnknown");
  return (
    <Tag
      bordered
      className="status-badge"
      style={{
        color: palette.color,
        background: palette.background,
        borderColor: palette.borderColor
      }}
    >
      {label}
    </Tag>
  );
}
