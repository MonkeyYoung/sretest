import { Button, Form, Input, InputNumber, Select, Switch } from "antd";
import type { InputRef } from "antd";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  MAX_MONITOR_GROUP_NAME_LENGTH,
  MAX_MONITOR_HOST_LENGTH,
  MAX_MONITOR_NAME_LENGTH,
  MAX_MONITOR_URL_LENGTH
} from "../config/limits";
import { shouldDefaultFollowRedirects } from "../config/http-targets";
import { useAppPreferences } from "../context/app-provider";
import type { MonitorCreateInput } from "../types/monitors";

type Props = {
  disabled?: boolean;
  onSubmit: (values: MonitorCreateInput) => Promise<void>;
  initialValues?: Partial<MonitorCreateInput>;
  submitLabel?: string;
};

export type MonitorFormHandle = {
  focusName: () => void;
  reset: () => void;
};

type MonitorFormValues = {
  type: "http" | "tcp";
  name: string;
  groupName: string;
  url?: string;
  host?: string;
  port?: number;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  followRedirects?: boolean;
  latencyWarningThresholdMs?: number;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatusCodes?: number[];
  body?: string;
  headersText?: string;
};

export const COMMON_STATUS_CODE_OPTIONS = [
  "200",
  "201",
  "202",
  "204",
  "206",
  "301",
  "302",
  "304",
  "400",
  "401",
  "403",
  "404",
  "408",
  "409",
  "422",
  "429",
  "500",
  "502",
  "503",
  "504"
];

export const MonitorForm = forwardRef<MonitorFormHandle, Props>(function MonitorForm(
  { disabled = false, onSubmit, initialValues, submitLabel }: Props,
  ref
) {
  const [form] = Form.useForm<MonitorFormValues>();
  const { t } = useAppPreferences();
  const nameInputRef = useRef<InputRef | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const monitorType = Form.useWatch("type", form) ?? initialValues?.type ?? "http";
  const watchedUrl = Form.useWatch("url", form) ?? "";
  const initialHttpValues = initialValues?.type === "http" ? initialValues : undefined;
  const [followRedirectsTouched, setFollowRedirectsTouched] = useState(Boolean(initialHttpValues));

  useImperativeHandle(ref, () => ({
    focusName() {
      nameInputRef.current?.focus();
    },
    reset() {
      form.resetFields();
    }
  }));

  useEffect(() => {
    if (!initialValues) {
      return;
    }

    form.setFieldsValue({
      ...initialValues,
      headersText: initialValues?.type === "http" && initialValues.headers
        ? JSON.stringify(initialValues.headers, null, 2)
        : undefined
    });
  }, [form, initialValues]);

  useEffect(() => {
    if (monitorType !== "http" || followRedirectsTouched) {
      return;
    }

    form.setFieldValue("followRedirects", shouldDefaultFollowRedirects(watchedUrl));
  }, [followRedirectsTouched, form, monitorType, watchedUrl]);

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        type: "http",
        method: "GET",
        followRedirects: initialHttpValues?.followRedirects ?? false,
        intervalSeconds: 60,
        timeoutMs: 5000,
        expectedStatusCodes: [200],
        ...initialValues,
        headersText: initialHttpValues?.headers ? JSON.stringify(initialHttpValues.headers, null, 2) : undefined
      }}
      onFinish={(values) =>
        (async () => {
          setSubmitting(true);
          try {
            await onSubmit(
              values.type === "tcp"
                ? {
                    type: "tcp",
                    name: values.name,
                    groupName: values.groupName,
                    host: values.host ?? "",
                    port: values.port ?? 0,
                    intervalSeconds: values.intervalSeconds,
                    timeoutMs: values.timeoutMs
                  }
                : {
                    type: "http",
                    name: values.name,
                    groupName: values.groupName,
                    url: values.url ?? "",
                    method: values.method ?? "GET",
                    followRedirects: values.followRedirects ?? false,
                    latencyWarningThresholdMs: values.latencyWarningThresholdMs ?? undefined,
                    intervalSeconds: values.intervalSeconds,
                    timeoutMs: values.timeoutMs,
                    expectedStatusCodes: values.expectedStatusCodes ?? [200],
                    headers: values.headersText?.trim() ? parseHeaders(values.headersText) : undefined,
                    body: values.body?.trim() ? values.body : undefined
                  }
            );
          } finally {
            setSubmitting(false);
          }
        })()
      }
    >
      <Form.Item
        label={t("formName")}
        name="name"
        rules={[{ required: true }, { max: MAX_MONITOR_NAME_LENGTH, message: t("validationMonitorNameMax") }]}
      >
        <Input ref={nameInputRef} aria-label={t("formName")} disabled={disabled} maxLength={MAX_MONITOR_NAME_LENGTH} />
      </Form.Item>
      <Form.Item
        label={t("formGroup")}
        name="groupName"
        rules={[{ required: true }, { max: MAX_MONITOR_GROUP_NAME_LENGTH, message: t("validationGroupNameMax") }]}
      >
        <Input aria-label={t("formGroup")} disabled={disabled} maxLength={MAX_MONITOR_GROUP_NAME_LENGTH} />
      </Form.Item>
      <Form.Item label={t("formType")} name="type" rules={[{ required: true }]}>
        <Select
          aria-label={t("formType")}
          disabled={disabled}
          options={[
            { label: t("monitorTypeHttp"), value: "http" },
            { label: t("monitorTypeTcp"), value: "tcp" }
          ]}
        />
      </Form.Item>
      {monitorType === "tcp" ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Form.Item
            label={t("formHost")}
            name="host"
            rules={[{ required: true }, { max: MAX_MONITOR_HOST_LENGTH, message: t("validationHostMax") }]}
          >
            <Input aria-label={t("formHost")} disabled={disabled} maxLength={MAX_MONITOR_HOST_LENGTH} />
          </Form.Item>
          <Form.Item label={t("formPort")} name="port" rules={[{ required: true }]}>
            <InputNumber aria-label={t("formPort")} className="w-full" disabled={disabled} min={1} max={65535} />
          </Form.Item>
        </div>
      ) : (
        <>
          <Form.Item
            label={t("formUrl")}
            name="url"
            rules={[
              { required: true, type: "url" },
              { max: MAX_MONITOR_URL_LENGTH, message: t("validationUrlMax") }
            ]}
          >
            <Input aria-label={t("formUrl")} disabled={disabled} maxLength={MAX_MONITOR_URL_LENGTH} />
          </Form.Item>
          <Form.Item
            label={t("formFollowRedirects")}
            name="followRedirects"
            valuePropName="checked"
            extra={t("formFollowRedirectsHelp")}
          >
            <Switch
              aria-label={t("formFollowRedirects")}
              disabled={disabled}
              onChange={() => setFollowRedirectsTouched(true)}
            />
          </Form.Item>
          <Form.Item
            label={t("formLatencyWarningThreshold")}
            name="latencyWarningThresholdMs"
            extra={t("formLatencyWarningThresholdHelp")}
          >
            <InputNumber
              aria-label={t("formLatencyWarningThreshold")}
              className="w-full"
              disabled={disabled}
              min={1}
              precision={0}
            />
          </Form.Item>
        </>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {monitorType === "http" ? (
          <Form.Item label={t("formMethod")} name="method" rules={[{ required: true }]}>
            <Select
              aria-label={t("formMethod")}
              disabled={disabled}
              options={["GET", "POST", "PUT", "PATCH", "DELETE"].map((value) => ({
                label: value,
                value
              }))}
            />
          </Form.Item>
        ) : null}
        <Form.Item
          label={t("formInterval")}
          name="intervalSeconds"
          extra={t("formIntervalHelp")}
          rules={[{ required: true }]}
        >
          <InputNumber aria-label={t("formInterval")} className="w-full" disabled={disabled} min={10} />
        </Form.Item>
        <Form.Item
          label={t("formTimeout")}
          name="timeoutMs"
          extra={t("formTimeoutHelp")}
          rules={[{ required: true }]}
        >
          <InputNumber aria-label={t("formTimeout")} className="w-full" disabled={disabled} min={500} max={30000} />
        </Form.Item>
      </div>
      {monitorType === "http" ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Form.Item
              label={t("formHeaders")}
              name="headersText"
              extra={t("formHeadersHelp")}
              rules={[
                {
                  validator: async (_, value) => {
                    if (!value?.trim()) {
                      return;
                    }

                    parseHeaders(value);
                  }
                }
              ]}
            >
              <Input.TextArea aria-label={t("formHeaders")} disabled={disabled} rows={5} placeholder='{"Authorization":"Bearer token"}' />
            </Form.Item>
            <Form.Item label={t("formBody")} name="body" extra={t("formBodyHelp")}>
              <Input.TextArea aria-label={t("formBody")} disabled={disabled} rows={5} placeholder='{"ping":true}' />
            </Form.Item>
          </div>
          <Form.Item
            label={t("formExpectedStatusCodes")}
            name="expectedStatusCodes"
            rules={[{ required: true }]}
            extra={t("formExpectedStatusCodesHelp")}
          >
            <Select
              mode="tags"
              tokenSeparators={[","]}
              aria-label={t("formExpectedStatusCodes")}
              disabled={disabled}
              options={COMMON_STATUS_CODE_OPTIONS.map((value) => ({
                label: `${value}`,
                value
              }))}
            />
          </Form.Item>
        </>
      ) : null}
      <Button disabled={disabled} loading={submitting} type="primary" htmlType="submit">
        {submitLabel ?? t("formCreateMonitor")}
      </Button>
    </Form>
  );
});

MonitorForm.displayName = "MonitorForm";

function parseHeaders(value: string) {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Headers must be valid JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Headers must be a JSON object");
  }

  const entries = Object.entries(parsed);
  if (entries.some(([, headerValue]) => typeof headerValue !== "string")) {
    throw new Error("Header values must be strings");
  }

  return Object.fromEntries(entries) as Record<string, string>;
}
