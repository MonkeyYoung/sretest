import { Alert, App, Card } from "antd";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MonitorForm } from "../components/monitor-form";
import type { MonitorFormHandle } from "../components/monitor-form";
import { useAppPreferences } from "../context/app-provider";
import { ApiError } from "../services/http";
import { createMonitor, fetchDashboard, fetchMonitorDetail, updateMonitor } from "../services/monitors";
import { showErrorToast, showSuccessToast } from "../services/toast";
import type { MonitorCreateInput } from "../types/monitors";

export function ConfigPage() {
  const { message } = App.useApp();
  const [error, setError] = useState<string | null>(null);
  const [initialValues, setInitialValues] = useState<MonitorCreateInput | null>(null);
  const [monitorCount, setMonitorCount] = useState(0);
  const monitorFormRef = useRef<MonitorFormHandle>(null);
  const { t } = useAppPreferences();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditMode = Boolean(id);

  useEffect(() => {
    fetchDashboard()
      .then((dashboard) => {
        setMonitorCount(dashboard.summary.totalMonitors);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!id) {
      return;
    }

    fetchMonitorDetail(id)
      .then((detail) => {
        const nextValues: MonitorCreateInput =
          detail.type === "tcp"
            ? {
                type: "tcp",
                name: detail.name,
                groupName: detail.groupName,
                intervalSeconds: detail.intervalSeconds,
                timeoutMs: detail.timeoutMs,
                host: detail.host ?? "",
                port: detail.port ?? 0
              }
            : {
                type: "http",
                name: detail.name,
                groupName: detail.groupName,
                intervalSeconds: detail.intervalSeconds,
                timeoutMs: detail.timeoutMs,
                url: detail.url ?? "",
                method: detail.method as Extract<MonitorCreateInput, { type: "http" }>["method"],
                followRedirects: detail.followRedirects ?? false,
                latencyWarningThresholdMs: detail.latencyWarningThresholdMs,
                expectedStatusCodes: detail.expectedStatusCodes ?? [200],
                headers: detail.headers,
                body: detail.body
              };

        setInitialValues(nextValues);
        setError(null);
      })
      .catch((value: Error) => setError(value.message || t("updateMonitorFailed")));
  }, [id, t]);

  const handleSubmit = async (values: MonitorCreateInput) => {
    if (!id && monitorCount >= 200) {
      setError(t("monitorLimitReached"));
      return;
    }

    const normalizedValues =
      values.type === "http"
        ? {
            ...values,
            expectedStatusCodes: values.expectedStatusCodes.map((value) => Number(value))
          }
        : values;

    try {
      setError(null);
      if (id) {
        await updateMonitor(id, normalizedValues);
        showSuccessToast(message, t("monitorUpdated"));
      } else {
        await createMonitor(normalizedValues);
        showSuccessToast(message, t("monitorCreated"));
      }
      navigate("/monitors");
    } catch (value) {
      if (value instanceof ApiError && value.status === 409) {
        if (value.message === "Monitor name already exists") {
          setError(null);
          showErrorToast(message, t("monitorNameExists"));
          monitorFormRef.current?.focusName();
          return;
        }

        setError(value.message || t("monitorLimitReached"));
        return;
      }

      setError(value instanceof Error ? value.message : id ? t("updateMonitorFailed") : t("createMonitorFailed"));
    }
  };

  return (
    <div className="space-y-6">
      <div className="page-header-block">
        <h1 className="page-heading">{isEditMode ? t("editMonitorTitle") : t("monitorConfigTitle")}</h1>
        <p className="page-description">{isEditMode ? t("editMonitorSubtitle") : t("monitorConfigSubtitle")}</p>
      </div>
      {error ? <Alert type="error" message={error} /> : null}
      <Card className="surface-card">
        <MonitorForm
          ref={monitorFormRef}
          disabled={!isEditMode && monitorCount >= 200}
          onSubmit={handleSubmit}
          initialValues={initialValues ?? undefined}
          submitLabel={isEditMode ? t("editMonitorTitle") : undefined}
        />
      </Card>
    </div>
  );
}
