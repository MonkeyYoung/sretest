import { Button, Card, Select } from "antd";
import type { Ref } from "react";
import { useEffect, useMemo, useState } from "react";
import { useAppPreferences } from "../context/app-provider";
import { MonitorForm } from "./monitor-form";
import type { MonitorFormHandle } from "./monitor-form";
import type { AddBoardItemInput } from "../types/boards";
import type { MonitorCreateInput } from "../types/monitors";

type MonitorOption = {
  id: string;
  name: string;
  groupName: string;
};

type Props = {
  disabled?: boolean;
  disabledReason?: string;
  loading?: boolean;
  monitors: MonitorOption[];
  monitorFormRef?: Ref<MonitorFormHandle>;
  onCreateMonitor: (payload: MonitorCreateInput) => Promise<void> | void;
  onSubmit: (payload: AddBoardItemInput) => Promise<void> | void;
};

type SourceMode = "monitor" | "create";

export function BoardItemForm({
  disabled = false,
  disabledReason,
  loading = false,
  monitors,
  monitorFormRef,
  onCreateMonitor,
  onSubmit
}: Props) {
  const { t } = useAppPreferences();
  const [mode, setMode] = useState<SourceMode>("monitor");
  const [monitorId, setMonitorId] = useState(monitors[0]?.id ?? "");
  const [submitting, setSubmitting] = useState(false);

  const monitorOptions = useMemo(
    () => monitors.map((monitor) => ({ value: monitor.id, label: `${monitor.name} · ${monitor.groupName}` })),
    [monitors]
  );

  useEffect(() => {
    if (!monitorId && monitors[0]) {
      setMonitorId(monitors[0].id);
    }
  }, [monitorId, monitors]);

  async function handleMonitorSubmit() {
    setSubmitting(true);
    try {
      await onSubmit({
        source: {
          type: "monitor",
          monitorId
        }
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateMonitorSubmit(values: MonitorCreateInput) {
    setSubmitting(true);
    try {
      await onCreateMonitor(values);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="surface-card board-item-form-card">
      <div className="page-eyebrow mb-2">{t("addBoardItem")}</div>
      <div className="board-form-grid">
        {disabled && disabledReason ? <p className="page-description !mb-0">{disabledReason}</p> : null}
        <div className="board-source-toggle" role="tablist" aria-label={t("boardItemType")}>
          <button
            aria-pressed={mode === "monitor"}
            className={`board-source-toggle__button ${mode === "monitor" ? "board-source-toggle__button--active" : ""}`}
            disabled={disabled}
            onClick={() => setMode("monitor")}
            title={disabled ? disabledReason : undefined}
            type="button"
          >
            {t("existingMonitor")}
          </button>
          <button
            aria-pressed={mode === "create"}
            className={`board-source-toggle__button ${mode === "create" ? "board-source-toggle__button--active" : ""}`}
            disabled={disabled}
            onClick={() => setMode("create")}
            title={disabled ? disabledReason : undefined}
            type="button"
          >
            {t("boardCreateMonitor")}
          </button>
        </div>

        {mode === "monitor" ? (
          <>
            <label className="board-field">
              <span className="board-field-label">{t("monitor")}</span>
              <Select
                aria-label={t("monitor")}
                className="board-field-select"
                disabled={disabled || monitors.length === 0}
                options={
                  monitorOptions.length === 0
                    ? [{ value: "", label: t("noMonitorsAvailable") }]
                    : monitorOptions
                }
                value={monitorId}
                onChange={(value) => setMonitorId(value)}
              />
            </label>
            <div>
              <Button
                className="board-form-submit"
                disabled={disabled}
                loading={loading || submitting}
                title={disabled ? disabledReason : undefined}
                type="primary"
                onClick={() => void handleMonitorSubmit()}
              >
                {t("addItem")}
              </Button>
            </div>
          </>
        ) : (
          <MonitorForm
            ref={monitorFormRef}
            disabled={disabled}
            onSubmit={handleCreateMonitorSubmit}
            submitLabel={t("formCreateMonitor")}
          />
        )}
      </div>
    </Card>
  );
}
