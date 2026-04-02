import {
  App as AntdApp,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  List,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { AppPagination } from "../components/app-pagination";
import { shouldDefaultFollowRedirects } from "../config/http-targets";
import { useAppPreferences } from "../context/app-provider";
import { useAuth } from "../context/auth-provider";
import { showErrorToast } from "../services/toast";
import {
  executeApiConsoleRequest,
  fetchApiConsoleHistory,
  type ApiConsoleHistoryEntry,
  type ApiConsoleRequestInput,
  type ApiConsoleResponse
} from "../services/api-console";
const RESPONSE_BODY_PAGE_SIZE = 1200;
const COPY_FEEDBACK_MS = 3000;

const METHOD_OPTIONS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const BODYLESS_METHODS = new Set(["GET", "HEAD"]);

export function ApiConsolePage() {
  const { message } = AntdApp.useApp();
  const { t } = useAppPreferences();
  const { user } = useAuth();
  const [requestType, setRequestType] = useState<"http" | "tcp">("http");
  const [method, setMethod] = useState("GET");
  const [url, setUrl] = useState("");
  const [followRedirects, setFollowRedirects] = useState(false);
  const [followRedirectsTouched, setFollowRedirectsTouched] = useState(false);
  const [headersText, setHeadersText] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState<number | null>(null);
  const [timeoutMs, setTimeoutMs] = useState(10000);
  const [response, setResponse] = useState<ApiConsoleResponse | null>(null);
  const [history, setHistory] = useState<ApiConsoleHistoryEntry[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bodyPage, setBodyPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(5);
  const [copiedSection, setCopiedSection] = useState<"headers" | "body" | null>(null);

  useEffect(() => {
    void loadHistory(historyPage, historyPageSize);
  }, [historyPage, historyPageSize]);

  useEffect(() => {
    if (!error) {
      return;
    }

    const timer = window.setTimeout(() => {
      setError(null);
    }, 3000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [error]);

  useEffect(() => {
    if (!copiedSection) {
      return;
    }

    const timer = window.setTimeout(() => {
      setCopiedSection(null);
    }, COPY_FEEDBACK_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [copiedSection]);

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);

    try {
      if (requestType === "http" && headersText.trim()) {
        JSON.parse(headersText);
      }

      const requestInput =
        requestType === "tcp"
          ? ({
              type: "tcp",
              host,
              port: port ?? 0,
              timeoutMs
            } satisfies ApiConsoleRequestInput)
          : ({
              type: "http",
              method,
              url,
              followRedirects,
              headersText,
              bodyText,
              timeoutMs
            } satisfies ApiConsoleRequestInput);

      const nextResponse = await executeApiConsoleRequest(requestInput);
      setResponse(nextResponse);
      setBodyPage(1);
      setHistoryPage(1);
      await loadHistory(1, historyPageSize);
    } catch (value) {
      const nextError =
        value instanceof Error
          ? normalizeErrorMessage(
              value.message,
              t("apiConsoleInvalidHeaders"),
              t("apiConsoleTimeout"),
              t("apiConsoleFetchFailed"),
              t("apiConsoleTargetNotAllowed"),
              t("apiConsoleAuthRequired"),
              {
                connectionRefused: t("apiConsoleTcpRefused"),
                hostNotFound: t("apiConsoleTcpHostNotFound"),
                hostUnreachable: t("apiConsoleTcpHostUnreachable"),
                networkUnreachable: t("apiConsoleTcpNetworkUnreachable")
              }
            )
          : t("apiConsoleError");
      setError(nextError);
      showErrorToast(message, nextError);
      setResponse(null);
    } finally {
      setLoading(false);
    }
  };

  const formattedBody = response ? formatBody(response.bodyText) : "";
  const showRequestBody = requestType === "http" && !BODYLESS_METHODS.has(method.toUpperCase());
  const availableMethodOptions = useMemo(
    () => (user?.role === "viewer" ? ["GET"] : METHOD_OPTIONS),
    [user?.role]
  );

  async function loadHistory(page: number, pageSize: number) {
    try {
      const nextPage = await fetchApiConsoleHistory(page, pageSize);
      setHistory(nextPage.items);
      setHistoryTotal(nextPage.total);
    } catch (value) {
      console.error(value);
    }
  }

  useEffect(() => {
    if (user?.role === "viewer" && method !== "GET") {
      setMethod("GET");
    }
  }, [method, user?.role]);

  useEffect(() => {
    if (requestType !== "http" || followRedirectsTouched) {
      return;
    }

    setFollowRedirects(shouldDefaultFollowRedirects(url));
  }, [followRedirectsTouched, requestType, url]);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div className="space-y-6">
        <div className="page-header-block">
          <h1 className="page-heading">{t("apiConsoleTitle")}</h1>
          <p className="page-description">{t("apiConsoleSubtitle")}</p>
        </div>

        <Card className="surface-card">
          <div className="space-y-4">
            <div>
              <div className="field-label">{t("formType")}</div>
              <Segmented
                block
                value={requestType}
                onChange={(value) => setRequestType(value as "http" | "tcp")}
                options={[
                  { label: t("monitorTypeHttp"), value: "http" },
                  { label: t("monitorTypeTcp"), value: "tcp" }
                ]}
              />
            </div>

            {requestType === "http" ? (
              <>
                <div>
                  <div className="field-label">{t("formMethod")}</div>
                  <Segmented
                    block
                    value={method}
                    onChange={(value) => setMethod(String(value))}
                    options={availableMethodOptions}
                  />
                </div>

                <div>
                  <div className="field-label">{t("formUrl")}</div>
                  <Input
                    id="api-console-url"
                    aria-label={t("formUrl")}
                    name="url"
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                  />
                </div>

                <div>
                  <div className="field-label">{t("formTimeout")}</div>
                  <InputNumber
                    className="w-full"
                    id="api-console-timeout"
                    aria-label={t("formTimeout")}
                    min={100}
                    max={30000}
                    name="timeoutMs"
                    step={100}
                    value={timeoutMs}
                    onChange={(value) => setTimeoutMs(typeof value === "number" ? value : 10000)}
                  />
                </div>

                <div>
                  <div className="field-label">{t("formFollowRedirects")}</div>
                  <Space align="center">
                    <Switch
                      aria-label={t("formFollowRedirects")}
                      checked={followRedirects}
                      onChange={(checked) => {
                        setFollowRedirectsTouched(true);
                        setFollowRedirects(checked);
                      }}
                    />
                    <span className="page-description !mb-0">{t("formFollowRedirectsHelp")}</span>
                  </Space>
                </div>

                <div>
                  <div className="field-label">{t("formHeaders")}</div>
                  <Input.TextArea
                    id="api-console-headers"
                    aria-label={t("formHeaders")}
                    name="headers"
                    rows={5}
                    value={headersText}
                    onChange={(event) => setHeadersText(event.target.value)}
                    placeholder='{"Authorization":"Bearer token"}'
                  />
                </div>

                {showRequestBody ? (
                  <div>
                    <div className="field-label">{t("formBody")}</div>
                    <Input.TextArea
                      id="api-console-body"
                      aria-label={t("formBody")}
                      name="body"
                      rows={6}
                      value={bodyText}
                      onChange={(event) => setBodyText(event.target.value)}
                      placeholder='{"ping":true}'
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div>
                  <div className="field-label">{t("formHost")}</div>
                  <Input
                    id="api-console-host"
                    aria-label={t("formHost")}
                    name="host"
                    value={host}
                    onChange={(event) => setHost(event.target.value)}
                  />
                </div>

                <div>
                  <div className="field-label">{t("formPort")}</div>
                  <InputNumber
                    className="w-full"
                    id="api-console-port"
                    aria-label={t("formPort")}
                    min={1}
                    max={65535}
                    name="port"
                    value={port}
                    onChange={(value) => setPort(typeof value === "number" ? value : null)}
                  />
                </div>

                <div>
                  <div className="field-label">{t("formTimeout")}</div>
                  <InputNumber
                    className="w-full"
                    id="api-console-tcp-timeout"
                    aria-label={t("formTimeout")}
                    min={100}
                    max={30000}
                    name="timeoutMs"
                    step={100}
                    value={timeoutMs}
                    onChange={(value) => setTimeoutMs(typeof value === "number" ? value : 5000)}
                  />
                </div>
              </>
            )}

            <Button
              type="primary"
              block
              onClick={handleSubmit}
              loading={loading}
              disabled={requestType === "tcp" ? !host.trim() || !port : !url.trim()}
            >
              {t("apiConsoleSend")}
            </Button>
          </div>
        </Card>

        <Card className="surface-card" title={t("apiConsoleHistory")}>
          {history.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("apiConsoleRecentEmpty")} />
          ) : (
            <List
              dataSource={history}
              renderItem={(item) => (
                <List.Item
                  className="api-console-history-item"
                  actions={[
                    <Button
                      key={`${item.id}-view`}
                      size="small"
                      onClick={() => {
                        setResponse(item.response as ApiConsoleResponse);
                        setBodyPage(1);
                      }}
                    >
                      {t("apiConsoleViewResult")}
                    </Button>
                  ]}
                >
                  <List.Item.Meta
                    title={
                      <Space size="small" wrap>
                        <Tag color="green" className="api-console-method-tag">
                          {item.type === "tcp" ? "TCP" : String(item.request.method ?? "GET")}
                        </Tag>
                        <span className="history-url">{getRequestLabel(item)}</span>
                      </Space>
                    }
                    description={new Date(item.createdAt).toLocaleString()}
                  />
                </List.Item>
              )}
            />
          )}
          {historyTotal > historyPageSize ? (
            <div className="pt-3">
              <AppPagination
                current={historyPage}
                pageSize={historyPageSize}
                total={historyTotal}
                onChange={(nextPage, nextPageSize) => {
                  setHistoryPage(nextPage);
                  if (nextPageSize !== historyPageSize) {
                    setHistoryPageSize(nextPageSize);
                  }
                }}
              />
            </div>
          ) : null}
        </Card>
      </div>

      <div className="space-y-6 xl:pt-[108px]">
        <Card className="surface-card" title={t("apiConsoleResponse")}>
          {loading ? (
            <div className="api-console-state">
              <Spin />
            </div>
          ) : response ? (
            <div className="space-y-5">
              <Space wrap size="middle">
                <div>
                  <div className="field-label">{t("apiConsoleStatus")}</div>
                  <div className="response-highlight">
                    {response.status} {response.statusText}
                  </div>
                </div>
                <div>
                  <div className="field-label">{t("apiConsoleDuration")}</div>
                  <div className="response-highlight">{response.durationMs} ms</div>
                </div>
                {response.target ? (
                  <div>
                    <div className="field-label">{t("address")}</div>
                    <div className="response-highlight">{response.target}</div>
                  </div>
                ) : null}
              </Space>

              {response.kind === "http" ? (
                <>
                  <div>
                      <div className="response-section-header">
                        <div className="field-label !mb-0">{t("apiConsoleResponseHeaders")}</div>
                      <Button
                        size="small"
                        className={
                          copiedSection === "headers"
                            ? "api-console-copy-button api-console-copy-button--copied"
                            : "api-console-copy-button"
                        }
                        disabled={copiedSection === "headers"}
                        onClick={async () => {
                          await copyToClipboard(JSON.stringify(response.headers, null, 2));
                          setCopiedSection("headers");
                        }}
                      >
                        {copiedSection === "headers" ? t("apiConsoleCopied") : t("apiConsoleCopyHeaders")}
                      </Button>
                    </div>
                    <pre className="code-surface">{JSON.stringify(response.headers, null, 2)}</pre>
                  </div>

                  <div>
                      <div className="response-section-header">
                        <div className="field-label !mb-0">{t("apiConsoleResponseBody")}</div>
                      <Button
                        size="small"
                        className={
                          copiedSection === "body"
                            ? "api-console-copy-button api-console-copy-button--copied"
                            : "api-console-copy-button"
                        }
                        disabled={copiedSection === "body"}
                        onClick={async () => {
                          await copyToClipboard(formattedBody);
                          setCopiedSection("body");
                        }}
                      >
                        {copiedSection === "body" ? t("apiConsoleCopied") : t("apiConsoleCopyBody")}
                      </Button>
                    </div>
                    <pre className="code-surface">{paginateContent(formattedBody, bodyPage)}</pre>
                    {formattedBody.length > RESPONSE_BODY_PAGE_SIZE ? (
                      <div className="pt-3">
                        <AppPagination
                          current={bodyPage}
                          pageSize={RESPONSE_BODY_PAGE_SIZE}
                          total={formattedBody.length}
                          showSizeChanger={false}
                          onChange={(nextPage) => setBodyPage(nextPage)}
                        />
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : (
            <div className="api-console-state">
              <div>
                <div className="response-highlight">{t("apiConsoleReady")}</div>
                <p className="page-description mt-2">{t("apiConsoleReadyHint")}</p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

async function copyToClipboard(value: string) {
  await navigator.clipboard.writeText(value);
}

function getRequestLabel(item: ApiConsoleHistoryEntry) {
  if (item.type === "tcp") {
    return `${String(item.request.host ?? "")}:${String(item.request.port ?? "")}`;
  }

  return String(item.request.url ?? "");
}

function formatBody(value: string) {
  if (!value) {
    return "";
  }

  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function paginateContent(value: string, page: number) {
  const startIndex = (page - 1) * RESPONSE_BODY_PAGE_SIZE;
  return value.slice(startIndex, startIndex + RESPONSE_BODY_PAGE_SIZE);
}

function normalizeErrorMessage(
  message: string,
  invalidHeadersMessage: string,
  timeoutMessage: string,
  fetchFailedMessage: string,
  targetNotAllowedMessage: string,
  authRequiredMessage: string,
  networkMessages: {
    connectionRefused: string;
    hostNotFound: string;
    hostUnreachable: string;
    networkUnreachable: string;
  }
) {
  if (message.includes("JSON")) {
    return invalidHeadersMessage;
  }

  if (message === "Failed to fetch") {
    return fetchFailedMessage;
  }

  if (message === "Target is not allowed") {
    return targetNotAllowedMessage;
  }

  if (message === "Authentication required") {
    return authRequiredMessage;
  }

  const uppercaseMessage = message.toUpperCase();

  if (
    message === "Request timed out" ||
    message === "This operation was aborted" ||
    message === "The operation was aborted." ||
    message.toLowerCase().includes("timed out") ||
    message.toLowerCase().includes("aborted")
  ) {
    return timeoutMessage;
  }

  if (uppercaseMessage.includes("ECONNREFUSED")) {
    return networkMessages.connectionRefused;
  }

  if (uppercaseMessage.includes("ENOTFOUND")) {
    return networkMessages.hostNotFound;
  }

  if (uppercaseMessage.includes("EHOSTUNREACH")) {
    return networkMessages.hostUnreachable;
  }

  if (uppercaseMessage.includes("ENETUNREACH")) {
    return networkMessages.networkUnreachable;
  }

  return message;
}
