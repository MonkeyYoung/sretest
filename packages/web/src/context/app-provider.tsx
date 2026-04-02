import { App as AntdApp, ConfigProvider, theme as antdTheme } from "antd";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren
} from "react";
import { showErrorToast } from "../services/toast";

type AppTheme = "dark" | "light";
type AppLocale = "en" | "zh";

export type TranslationKey =
  | "appTitle"
  | "appSubtitle"
  | "workspaceTitle"
  | "workspaceCopy"
  | "overview"
  | "monitors"
  | "liveBoards"
  | "configuration"
  | "developerTools"
  | "systemHealth"
  | "securityRules"
  | "auditLogs"
  | "apiConsole"
  | "languageEnglish"
  | "languageChinese"
  | "themeDark"
  | "themeLight"
  | "metricMonitors"
  | "metricDegraded"
  | "metricAvgSuccess"
  | "metricAvgP95"
  | "metricMonitorsHint"
  | "metricDegradedHint"
  | "metricAvgSuccessHint"
  | "metricAvgP95Hint"
  | "metricGroupCoverage"
  | "overallHealth"
  | "overallHealthHint"
  | "overallHealthHealthy"
  | "overallHealthAttention"
  | "overallHealthRisk"
  | "overallHealthUnknown"
  | "dashboardEyebrow"
  | "latencyFocus"
  | "latencySubtitle"
  | "latencyGroupFilter"
  | "latencySort"
  | "allGroups"
  | "sortP95HighToLow"
  | "sortP95LowToHigh"
  | "sortNameAZ"
  | "sortSuccessHighToLow"
  | "monitor"
  | "address"
  | "group"
  | "status"
  | "successRate"
  | "p95"
  | "avgLatency"
  | "monitorConfigTitle"
  | "monitorConfigSubtitle"
  | "editMonitorTitle"
  | "editMonitorSubtitle"
  | "monitorListTitle"
  | "monitorListSubtitle"
  | "monitorAddAction"
  | "formName"
  | "formGroup"
  | "formUrl"
  | "formType"
  | "formHost"
  | "formPort"
  | "formMethod"
  | "formFollowRedirects"
  | "formFollowRedirectsHelp"
  | "formLatencyWarningThreshold"
  | "formLatencyWarningThresholdHelp"
  | "toggleEnabled"
  | "toggleDisabled"
  | "enableAction"
  | "disableAction"
  | "formInterval"
  | "formIntervalHelp"
  | "formTimeout"
  | "formTimeoutHelp"
  | "formHeaders"
  | "formHeadersHelp"
  | "formBody"
  | "formBodyHelp"
  | "formExpectedStatusCodes"
  | "formExpectedStatusCodesHelp"
  | "formCreateMonitor"
  | "validationMonitorNameMax"
  | "validationGroupNameMax"
  | "validationUrlMax"
  | "validationHostMax"
  | "validationBoardNameMax"
  | "validationUsernameMax"
  | "monitorTypeHttp"
  | "monitorTypeTcp"
  | "latestStatus"
  | "averageLatency"
  | "interval"
  | "timeout"
  | "probeTime"
  | "monitorCreated"
  | "monitorUpdated"
  | "monitorDeleted"
  | "monitorsDeleted"
  | "monitorEnabled"
  | "monitorDisabled"
  | "monitorNameExists"
  | "monitorLimitReached"
  | "createMonitorFailed"
  | "updateMonitorFailed"
  | "actions"
  | "delete"
  | "deleteSelected"
  | "selectedCount"
  | "edit"
  | "apiConsoleTitle"
  | "apiConsoleSubtitle"
  | "apiConsoleSend"
  | "apiConsoleHistory"
  | "apiConsoleRecentEmpty"
  | "apiConsoleResponse"
  | "apiConsoleResponseHeaders"
  | "apiConsoleResponseBody"
  | "apiConsoleStatus"
  | "apiConsoleDuration"
  | "apiConsoleReady"
  | "apiConsoleReadyHint"
  | "apiConsoleError"
  | "apiConsoleTimeout"
  | "apiConsoleFetchFailed"
  | "apiConsoleTargetNotAllowed"
  | "apiConsoleAuthRequired"
  | "permissionDenied"
  | "apiConsoleTcpRefused"
  | "apiConsoleTcpHostNotFound"
  | "apiConsoleTcpHostUnreachable"
  | "apiConsoleTcpNetworkUnreachable"
  | "apiConsoleInvalidHeaders"
  | "apiConsoleCopyHeaders"
  | "apiConsoleCopyBody"
  | "apiConsoleCopied"
  | "apiConsoleViewResult"
  | "loginTitle"
  | "loginSubtitle"
  | "loginEyebrow"
  | "loginBrandTitle"
  | "loginBrandSubtitle"
  | "loginHeroTitle"
  | "loginHeroSubtitle"
  | "loginMetricAssets"
  | "loginMetricAssetsValue"
  | "loginMetricAssetsCopy"
  | "loginMetricSignals"
  | "loginMetricSignalsValue"
  | "loginMetricSignalsCopy"
  | "loginMetricStatus"
  | "loginMetricStatusValue"
  | "loginMetricStatusCopy"
  | "loginFooterCopy"
  | "loginUsername"
  | "loginPassword"
  | "loginSubmit"
  | "loginFailed"
  | "logout"
  | "roleAdmin"
  | "roleViewer"
  | "sessionExpired"
  | "rateLimitReached"
  | "securityRulesTitle"
  | "securityRulesSubtitle"
  | "boardCreate"
  | "dashboardLiveBoards"
  | "boardDragHint"
  | "boardCreated"
  | "boardRestoreSmartOrder"
  | "boardRestoreSmartOrderDone"
  | "boardDeleted"
  | "boardUpdated"
  | "boardItemAdded"
  | "boardItemRemoved"
  | "save"
  | "boardName"
  | "boardEmpty"
  | "boardViewerHint"
  | "boardLimitReached"
  | "boardItemLimitReached"
  | "liveBoardsSubtitle"
  | "boardsCatalog"
  | "boardDetail"
  | "noBoardSelected"
  | "boardItemsAttachedOne"
  | "boardItemsAttachedMany"
  | "refreshCatalog"
  | "addBoardItem"
  | "boardItemType"
  | "boardMonitorCount"
  | "boardHealthyCount"
  | "boardLiveAction"
  | "boardNoRows"
  | "liveBoardBack"
  | "liveBoardBackToBoards"
  | "liveBoardNow"
  | "liveBoardEmpty"
  | "existingMonitor"
  | "boardCreateMonitor"
  | "boardRemove"
  | "noMonitorsAvailable"
  | "addItem"
  | "boardStatusSuccess"
  | "boardStatusWarning"
  | "boardStatusFailure"
  | "boardStatusUnknown"
  | "deletedMonitorTitle"
  | "deletedMonitorSubtitle"
  | "deletedMonitorError"
  | "disabledMonitorTitle"
  | "disabledMonitorSubtitle"
  | "disabledMonitorError"
  | "monitorStatusAll"
  | "monitorStatusDegraded"
  | "monitorStatusSuccess"
  | "monitorStatusWarning"
  | "monitorStatusFailure"
  | "monitorStatusUnknown"
  | "monitorStatusDisabled"
  | "monitorStatusFilter"
  | "monitorGroupFilter"
  | "monitorSort"
  | "sortAvgLatencyHighToLow"
  | "sortAvgLatencyLowToHigh"
  | "sortNone"
  | "sortAscending"
  | "sortDescending"
  | "viewMore"
  | "collapse"
  | "paginationPageSummary"
  | "paginationLastPage"
  | "monitorHistorySortField"
  | "monitorHistorySortDirection"
  | "boardMetricSuccessRate"
  | "boardMetricAvgLatency"
  | "boardStartedAt"
  | "refreshing"
  | "boardNoItems"
  | "boardExampleName"
  | "boardExampleGroup"
  | "boardExampleWindow"
  | "cancel"
  | "auditLogsTitle"
  | "auditLogsSubtitle"
  | "systemHealthTitle"
  | "systemHealthSubtitle"
  | "systemHealthRunCheck"
  | "systemHealthRefresh"
  | "systemHealthLatestCheck"
  | "systemHealthOverview"
  | "systemHealthLiveRequests"
  | "systemHealthRecentRequests"
  | "systemHealthUpcomingRequests"
  | "systemHealthDiagnostics"
  | "systemHealthApi"
  | "systemHealthDatabase"
  | "systemHealthScheduler"
  | "systemHealthMonitorCount"
  | "systemHealthBoardCount"
  | "systemHealthQueuedRequests"
  | "systemHealthInFlightRequests"
  | "systemHealthOverdueRequests"
  | "systemHealthSchedulerDrift"
  | "systemHealthLastSchedulerRun"
  | "systemHealthLastSuccessfulProbe"
  | "systemHealthNoRequests"
  | "systemHealthNoUpcoming"
  | "systemHealthNoDiagnostics"
  | "systemHealthStageAverages"
  | "systemHealthStageMaxima"
  | "systemHealthQueue"
  | "systemHealthExecution"
  | "systemHealthPersist"
  | "systemHealthTotal"
  | "auditAction"
  | "actor"
  | "time"
  | "outcome"
  | "details"
  | "target"
  | "search"
  | "searchAuditLogsPlaceholder"
  | "filterOutcome"
  | "allOutcomes"
  | "outcomeSuccessLabel"
  | "outcomeFailureLabel"
  | "outcomeBlockedLabel"
  | "exportCsv";

type AppContextValue = {
  locale: AppLocale;
  theme: AppTheme;
  setLocale: (value: AppLocale) => void;
  setTheme: (value: AppTheme) => void;
  t: (key: TranslationKey) => string;
};

const STORAGE_KEYS = {
  locale: "apitest.locale",
  theme: "apitest.theme"
} as const;

const messages: Record<AppLocale, Record<TranslationKey, string>> = {
  en: {
    appTitle: "API SRE Monitor",
    appSubtitle:
      "Track availability and latency for business-critical APIs with configuration-driven checks.",
    workspaceTitle: "Operations Console",
    workspaceCopy: "Unified visibility for health, latency, and API diagnostics.",
    overview: "Overview",
    monitors: "Monitors",
    liveBoards: "Live boards",
    configuration: "Configuration",
    developerTools: "Developer tools",
    systemHealth: "System health",
    securityRules: "Security rules",
    auditLogs: "Audit logs",
    apiConsole: "API Console",
    languageEnglish: "EN",
    languageChinese: "CN",
    themeDark: "Dark",
    themeLight: "Light",
    metricMonitors: "Monitors",
    metricDegraded: "Degraded",
    metricAvgSuccess: "Avg success",
    metricAvgP95: "Avg P95",
    metricMonitorsHint: "Covering {count} groups",
    metricDegradedHint: "Including failures and warnings",
    metricAvgSuccessHint: "Based on the latest probe rollup",
    metricAvgP95Hint: "Current overall latency level",
    metricGroupCoverage: "groups covered",
    overallHealth: "Overall health",
    overallHealthHint: "Composite score from average success rate and P95 latency",
    overallHealthHealthy: "Healthy",
    overallHealthAttention: "Attention",
    overallHealthRisk: "Risk",
    overallHealthUnknown: "Unknown",
    dashboardEyebrow: "Overview",
    latencyFocus: "Latency focus",
    latencySubtitle: "P95 latency by configured monitor",
    latencyGroupFilter: "Filter",
    latencySort: "Sort",
    allGroups: "All groups",
    sortP95HighToLow: "P95 high to low",
    sortP95LowToHigh: "P95 low to high",
    sortNameAZ: "Name A-Z",
    sortSuccessHighToLow: "Success high to low",
    monitor: "Monitor",
    address: "Address",
    group: "Group",
    status: "Status",
    successRate: "Success rate",
    p95: "P95",
    avgLatency: "Avg latency",
    monitorConfigTitle: "Configuration",
    monitorConfigSubtitle:
      "Add monitor definitions with SLA-oriented request settings and assertions.",
    editMonitorTitle: "Edit monitor",
    editMonitorSubtitle: "Update request settings and keep this monitor aligned with the service you want to probe.",
    monitorListTitle: "Monitors",
    monitorListSubtitle: "Review API health, latency, and endpoints across your configured checks.",
    monitorAddAction: "Add monitor",
    formName: "Name",
    formGroup: "Group",
    formType: "Type",
    formUrl: "URL",
    formHost: "Host",
    formPort: "Port",
    formMethod: "Method",
    formFollowRedirects: "Follow redirects",
    formFollowRedirectsHelp:
      "Recommended for public site availability checks; usually disable for APIs, callbacks, webhooks, and health endpoints.",
    formLatencyWarningThreshold: "Latency warning threshold (ms)",
    formLatencyWarningThresholdHelp:
      "Optional. Mark the monitor as warning when the latest successful response reaches this duration.",
    toggleEnabled: "Enabled",
    toggleDisabled: "Disabled",
    enableAction: "Enable",
    disableAction: "Disable",
    formInterval: "Interval (s)",
    formIntervalHelp: "Minimum 10 seconds",
    formTimeout: "Timeout (ms)",
    formTimeoutHelp: "Allowed range: 500 - 30000 ms",
    formHeaders: "Headers (JSON)",
    formHeadersHelp: 'Example: {"Authorization":"Bearer token"}',
    formBody: "Request body",
    formBodyHelp: "Useful for POST, PUT, and PATCH probes",
    formExpectedStatusCodes: "Expected status codes",
    formExpectedStatusCodesHelp: "Press Enter to add multiple values if needed",
    formCreateMonitor: "Create monitor",
    validationMonitorNameMax: "Name must be 64 characters or fewer",
    validationGroupNameMax: "Group must be 32 characters or fewer",
    validationUrlMax: "URL must be 2048 characters or fewer",
    validationHostMax: "Host must be 255 characters or fewer",
    validationBoardNameMax: "Board name must be 64 characters or fewer",
    validationUsernameMax: "Username must be 32 characters or fewer",
    monitorTypeHttp: "HTTP(S)",
    monitorTypeTcp: "TCP",
    latestStatus: "Latest status",
    averageLatency: "Average latency",
    interval: "Interval",
    timeout: "Timeout",
    probeTime: "Probe time",
    monitorCreated: "Monitor created",
    monitorUpdated: "Monitor updated",
    monitorDeleted: "Monitor deleted",
    monitorsDeleted: "Deleted {count} monitors",
    monitorEnabled: "Monitor enabled",
    monitorDisabled: "Monitor disabled",
    monitorNameExists: "Monitor name already exists",
    monitorLimitReached: "Monitor limit reached. Maximum 200 monitors.",
    createMonitorFailed: "Unable to create monitor",
    updateMonitorFailed: "Unable to update monitor",
    actions: "Actions",
    delete: "Delete",
    deleteSelected: "Delete selected",
    selectedCount: "selected",
    edit: "Edit",
    apiConsoleTitle: "API Console",
    apiConsoleSubtitle: "Send live browser requests and inspect the response instantly, similar to a lightweight Postman.",
    apiConsoleSend: "Send request",
    apiConsoleHistory: "Recent requests",
    apiConsoleRecentEmpty: "No recent requests yet",
    apiConsoleResponse: "Live response",
    apiConsoleResponseHeaders: "Response headers",
    apiConsoleResponseBody: "Response body",
    apiConsoleStatus: "Status",
    apiConsoleDuration: "Duration",
    apiConsoleReady: "Ready to send",
    apiConsoleReadyHint: "Requests run through the backend proxy, and the server returns the final response details.",
    apiConsoleError: "Request failed",
    apiConsoleTimeout: "Request timed out",
    apiConsoleFetchFailed: "Network request failed",
    apiConsoleTargetNotAllowed: "Target is not allowed",
    apiConsoleAuthRequired: "Authentication required",
    permissionDenied: "Permission denied",
    apiConsoleTcpRefused: "Connection refused",
    apiConsoleTcpHostNotFound: "Host not found",
    apiConsoleTcpHostUnreachable: "Host unreachable",
    apiConsoleTcpNetworkUnreachable: "Network unreachable",
    apiConsoleInvalidHeaders: "Headers must be valid JSON",
    apiConsoleCopyHeaders: "Copy headers",
    apiConsoleCopyBody: "Copy body",
    apiConsoleCopied: "Copied",
    apiConsoleViewResult: "View result",
    loginTitle: "Welcome back",
    loginSubtitle: "Enter your account and password to access the operations workspace.",
    loginEyebrow: "API SRE access",
    loginBrandTitle: "SRE Monitor",
    loginBrandSubtitle: "API reliability console",
    loginHeroTitle: "Sign in to continue into the API SRE detection console",
    loginHeroSubtitle:
      "Track API health, latency, and live request diagnostics in one calm workspace for SRE and on-call teams.",
    loginMetricAssets: "Monitors",
    loginMetricAssetsValue: "200",
    loginMetricAssetsCopy: "Configure up to hundreds of HTTP and TCP checks with a single control plane.",
    loginMetricSignals: "Intervals",
    loginMetricSignalsValue: "30s",
    loginMetricSignalsCopy: "Run minute-level or sub-minute polling to catch degradations early.",
    loginMetricStatus: "Coverage",
    loginMetricStatusValue: "HTTP/TCP",
    loginMetricStatusCopy: "Switch between API assertions, latency checks, and port reachability.",
    loginFooterCopy: "Built for SRE, platform, and API operations teams.",
    loginUsername: "Username",
    loginPassword: "Password",
    loginSubmit: "Sign in",
    loginFailed: "Unable to sign in",
    logout: "Log out",
    roleAdmin: "Admin",
    roleViewer: "Viewer",
    sessionExpired: "Your session expired. Please sign in again.",
    rateLimitReached: "Rate limit reached",
    securityRulesTitle: "Security rules",
    securityRulesSubtitle: "Current protection rules for authentication, monitor mutations, and the developer tools proxy.",
    boardCreate: "Create board",
    dashboardLiveBoards: "Live board carousel",
    boardDragHint: "Drag cards to reorder. The order syncs between board list and homepage carousel.",
    boardCreated: "Board created",
    boardRestoreSmartOrder: "Restore smart order",
    boardRestoreSmartOrderDone: "Smart order restored",
    boardDeleted: "Board deleted",
    boardUpdated: "Board updated",
    boardItemAdded: "Item added to the board",
    boardItemRemoved: "Item removed from the board",
    save: "Save",
    boardName: "Board name",
    boardEmpty: "No boards yet.",
    boardViewerHint: "Only admins can create boards.",
    boardLimitReached: "Board limit reached. Maximum 20 boards.",
    boardItemLimitReached: "Board item limit reached. Maximum 25 items per board.",
    liveBoardsSubtitle: "Create upgrade-window boards, attach monitor snapshots, and keep temporary monitor checks in one place.",
    boardsCatalog: "Boards",
    boardDetail: "Board detail",
    noBoardSelected: "No board selected",
    boardItemsAttachedOne: "item attached",
    boardItemsAttachedMany: "items attached",
    refreshCatalog: "Refresh catalog",
    addBoardItem: "Add board item",
    boardItemType: "Item type",
    boardMonitorCount: "Monitor count",
    boardHealthyCount: "Successful",
    boardLiveAction: "Full screen mode",
    boardNoRows: "No live boards yet.",
    liveBoardBack: "Back to home",
    liveBoardBackToBoards: "Back to boards",
    liveBoardNow: "Monitoring now",
    liveBoardEmpty: "No board items yet.",
    existingMonitor: "Existing monitor",
    boardCreateMonitor: "Create monitor",
    boardRemove: "Remove",
    noMonitorsAvailable: "No monitors available",
    addItem: "Add item",
    boardStatusSuccess: "Success",
    boardStatusWarning: "Warning",
    boardStatusFailure: "Failure",
    boardStatusUnknown: "Unknown",
    deletedMonitorTitle: "Deleted monitor",
    deletedMonitorSubtitle: "This board item still points to a monitor that no longer exists.",
    deletedMonitorError: "This monitor was removed from the monitor list.",
    disabledMonitorTitle: "Disabled monitor",
    disabledMonitorSubtitle: "This board item points to a monitor that has been disabled.",
    disabledMonitorError: "This monitor is disabled and no longer participates in scheduling or refresh.",
    monitorStatusAll: "All statuses",
    monitorStatusDegraded: "Degraded",
    monitorStatusSuccess: "Success",
    monitorStatusWarning: "Warning",
    monitorStatusFailure: "Failure",
    monitorStatusUnknown: "Unknown",
    monitorStatusDisabled: "Disabled",
    monitorStatusFilter: "Status filter",
    monitorGroupFilter: "Group filter",
    monitorSort: "Sort monitors",
    sortAvgLatencyHighToLow: "Avg latency high to low",
    sortAvgLatencyLowToHigh: "Avg latency low to high",
    sortNone: "Default order",
    sortAscending: "Ascending",
    sortDescending: "Descending",
    viewMore: "View more",
    collapse: "Collapse",
    paginationPageSummary: "Page {current} / {total}",
    paginationLastPage: "Last page",
    monitorHistorySortField: "History field",
    monitorHistorySortDirection: "History order",
    boardMetricSuccessRate: "success",
    boardMetricAvgLatency: "avg",
    boardStartedAt: "Started at",
    refreshing: "Refreshing",
    boardNoItems: "No board items yet.",
    boardExampleName: "Redis Port",
    boardExampleGroup: "cache",
    boardExampleWindow: "Upgrade window",
    cancel: "Cancel",
    auditLogsTitle: "Audit logs",
    auditLogsSubtitle: "Review security-relevant operations across login, monitor changes, and developer tool usage.",
    systemHealthTitle: "System health",
    systemHealthSubtitle:
      "Inspect platform health, scheduler pressure, live outbound requests, and run an on-demand self-check.",
    systemHealthRunCheck: "Run system self-check",
    systemHealthRefresh: "Refresh status",
    systemHealthLatestCheck: "Latest self-check result",
    systemHealthOverview: "Platform overview",
    systemHealthLiveRequests: "In-flight requests",
    systemHealthRecentRequests: "Recent requests",
    systemHealthUpcomingRequests: "Upcoming requests",
    systemHealthDiagnostics: "Diagnostics",
    systemHealthApi: "API service",
    systemHealthDatabase: "Database",
    systemHealthScheduler: "Scheduler",
    systemHealthMonitorCount: "Monitor count",
    systemHealthBoardCount: "Board count",
    systemHealthQueuedRequests: "Queued requests",
    systemHealthInFlightRequests: "In-flight requests",
    systemHealthOverdueRequests: "Overdue requests",
    systemHealthSchedulerDrift: "Scheduler drift",
    systemHealthLastSchedulerRun: "Last scheduler run",
    systemHealthLastSuccessfulProbe: "Last successful probe",
    systemHealthNoRequests: "No requests are currently visible.",
    systemHealthNoUpcoming: "No scheduled requests in the next 60 seconds.",
    systemHealthNoDiagnostics: "No diagnostic data yet.",
    systemHealthStageAverages: "Stage averages",
    systemHealthStageMaxima: "Stage peaks",
    systemHealthQueue: "queue",
    systemHealthExecution: "exec",
    systemHealthPersist: "persist",
    systemHealthTotal: "total",
    auditAction: "Action",
    actor: "Actor",
    time: "Time",
    outcome: "Outcome",
    details: "Details",
    target: "Target",
    search: "Search",
    searchAuditLogsPlaceholder: "Search actor, action, target",
    filterOutcome: "Outcome",
    allOutcomes: "All outcomes",
    outcomeSuccessLabel: "Success",
    outcomeFailureLabel: "Failure",
    outcomeBlockedLabel: "Blocked",
    exportCsv: "Export CSV"
  },
  zh: {
    appTitle: "API SRE 监控台",
    appSubtitle: "面向关键业务 API 的可用性与延迟监控，支持配置化巡检。",
    workspaceTitle: "运维控制台",
    workspaceCopy: "统一查看健康状态、延迟趋势与接口调试结果。",
    overview: "总览",
    monitors: "监控项",
    liveBoards: "实时看板",
    configuration: "配置",
    developerTools: "开发者工具",
    systemHealth: "系统自检",
    securityRules: "安全规则",
    auditLogs: "审计日志",
    apiConsole: "接口调试",
    languageEnglish: "EN",
    languageChinese: "CN",
    themeDark: "深色",
    themeLight: "浅色",
    metricMonitors: "监控总数",
    metricDegraded: "异常数量",
    metricAvgSuccess: "平均成功率",
    metricAvgP95: "平均 P95",
    metricMonitorsHint: "覆盖 {count} 个分组",
    metricDegradedHint: "包含失败与告警",
    metricAvgSuccessHint: "基于最近一轮探测汇总",
    metricAvgP95Hint: "当前整体延迟水平",
    metricGroupCoverage: "个分组",
    overallHealth: "整体健康度",
    overallHealthHint: "由全量接口平均成功率与 P95 延迟综合计算",
    overallHealthHealthy: "健康",
    overallHealthAttention: "关注",
    overallHealthRisk: "风险",
    overallHealthUnknown: "未知",
    dashboardEyebrow: "总览",
    latencyFocus: "延迟聚焦",
    latencySubtitle: "按监控项展示的 P95 延迟",
    latencyGroupFilter: "筛选",
    latencySort: "排序",
    allGroups: "全部分组",
    sortP95HighToLow: "P95 从高到低",
    sortP95LowToHigh: "P95 从低到高",
    sortNameAZ: "名称 A-Z",
    sortSuccessHighToLow: "成功率从高到低",
    monitor: "监控项",
    address: "地址",
    group: "分组",
    status: "状态",
    successRate: "成功率",
    p95: "P95",
    avgLatency: "平均延迟",
    monitorConfigTitle: "监控配置",
    monitorConfigSubtitle: "新增监控项，配置面向 SLA 的请求参数与断言。",
    editMonitorTitle: "编辑监控项",
    editMonitorSubtitle: "更新请求参数和巡检配置，让监控项始终对应当前服务状态。",
    monitorListTitle: "监控项",
    monitorListSubtitle: "查看已配置接口的健康状态、延迟表现和探测地址。",
    monitorAddAction: "新增监控项",
    formName: "名称",
    formGroup: "分组",
    formType: "类型",
    formUrl: "地址",
    formHost: "主机",
    formPort: "端口",
    formMethod: "方法",
    formFollowRedirects: "自动跟随重定向",
    formFollowRedirectsHelp: "适合官网、门户等站点可用性监控；API、回调、Webhook 和健康检查通常建议关闭。",
    formLatencyWarningThreshold: "响应时间告警阈值（毫秒）",
    formLatencyWarningThresholdHelp: "可选。最新一次成功响应达到该耗时后，监控项显示为需关注。",
    toggleEnabled: "开启",
    toggleDisabled: "关闭",
    enableAction: "启用",
    disableAction: "禁用",
    formInterval: "间隔（秒）",
    formIntervalHelp: "最短 10 秒",
    formTimeout: "超时（毫秒）",
    formTimeoutHelp: "允许范围：500 - 30000 毫秒",
    formHeaders: "请求头（JSON）",
    formHeadersHelp: '例如：{"Authorization":"Bearer token"}',
    formBody: "请求体",
    formBodyHelp: "适用于 POST、PUT、PATCH 等探测请求",
    formExpectedStatusCodes: "期望状态码",
    formExpectedStatusCodesHelp: "如需多个状态码，可按 Enter 继续添加",
    formCreateMonitor: "创建监控项",
    validationMonitorNameMax: "名称最多 64 个字符",
    validationGroupNameMax: "分组最多 32 个字符",
    validationUrlMax: "地址最多 2048 个字符",
    validationHostMax: "主机最多 255 个字符",
    validationBoardNameMax: "看板名称最多 64 个字符",
    validationUsernameMax: "用户名最多 32 个字符",
    monitorTypeHttp: "HTTP(S)",
    monitorTypeTcp: "TCP",
    latestStatus: "最新状态",
    averageLatency: "平均延迟",
    interval: "巡检间隔",
    timeout: "超时时间",
    probeTime: "探测时间",
    monitorCreated: "监控项已创建",
    monitorUpdated: "监控项已更新",
    monitorDeleted: "监控项已删除",
    monitorsDeleted: "已删除 {count} 个监控项",
    monitorEnabled: "监控项已启用",
    monitorDisabled: "监控项已禁用",
    monitorNameExists: "监控项名称已存在",
    monitorLimitReached: "监控项数量已达上限，最多 200 个。",
    createMonitorFailed: "创建监控项失败",
    updateMonitorFailed: "更新监控项失败",
    actions: "操作",
    delete: "删除",
    deleteSelected: "删除选中",
    selectedCount: "已选",
    edit: "编辑",
    apiConsoleTitle: "接口调试",
    apiConsoleSubtitle: "像轻量版 Postman 一样直接在浏览器中发起实时请求，并立即查看返回结果。",
    apiConsoleSend: "发送请求",
    apiConsoleHistory: "最近请求",
    apiConsoleRecentEmpty: "暂时没有最近请求",
    apiConsoleResponse: "实时响应",
    apiConsoleResponseHeaders: "响应头",
    apiConsoleResponseBody: "响应体",
    apiConsoleStatus: "状态",
    apiConsoleDuration: "耗时",
    apiConsoleReady: "准备就绪",
    apiConsoleReadyHint: "请求会通过后端代理转发，并由服务器返回最终响应结果。",
    apiConsoleError: "请求失败",
    apiConsoleTimeout: "请求超时",
    apiConsoleFetchFailed: "网络请求失败",
    apiConsoleTargetNotAllowed: "目标地址不被允许",
    apiConsoleAuthRequired: "需要登录",
    permissionDenied: "没有权限执行该操作",
    apiConsoleTcpRefused: "连接被拒绝",
    apiConsoleTcpHostNotFound: "主机不存在",
    apiConsoleTcpHostUnreachable: "主机不可达",
    apiConsoleTcpNetworkUnreachable: "网络不可达",
    apiConsoleInvalidHeaders: "请求头必须是合法 JSON",
    apiConsoleCopyHeaders: "复制响应头",
    apiConsoleCopyBody: "复制响应体",
    apiConsoleCopied: "已复制",
    apiConsoleViewResult: "查看结果",
    loginTitle: "欢迎回来",
    loginSubtitle: "输入账号和密码进入运维管理平台。",
    loginEyebrow: "SRE API 访问",
    loginBrandTitle: "SRE Monitor",
    loginBrandSubtitle: "API 检测控制台",
    loginHeroTitle: "登录后继续进入 API SRE 检测台",
    loginHeroSubtitle: "统一查看 API 可用性、延迟、实时调试与端口连通性，帮助值班人员更快定位和追踪问题。",
    loginMetricAssets: "监控项",
    loginMetricAssetsValue: "200",
    loginMetricAssetsCopy: "面向数百个 HTTP 与 TCP 探测目标的统一配置入口。",
    loginMetricSignals: "巡检频率",
    loginMetricSignalsValue: "30 秒",
    loginMetricSignalsCopy: "支持分钟级与更高频巡检，尽早发现 API 异常与抖动。",
    loginMetricStatus: "检测覆盖",
    loginMetricStatusValue: "HTTP/TCP",
    loginMetricStatusCopy: "覆盖接口断言、延迟观测以及端口连通性检测。",
    loginFooterCopy: "为 SRE、平台工程和 API 运维团队提供统一入口。",
    loginUsername: "用户名",
    loginPassword: "密码",
    loginSubmit: "登录",
    loginFailed: "登录失败",
    logout: "退出登录",
    roleAdmin: "管理员",
    roleViewer: "只读用户",
    sessionExpired: "登录会话已过期，请重新登录。",
    rateLimitReached: "请求过于频繁",
    securityRulesTitle: "安全规则",
    securityRulesSubtitle: "查看当前已生效的登录、监控项写操作以及开发者工具代理安全规则。",
    boardCreate: "新建看板",
    dashboardLiveBoards: "实时看板轮播",
    boardDragHint: "按住卡片可拖拽排序，顺序会同步到看板列表和首页轮播。",
    boardCreated: "看板已创建",
    boardRestoreSmartOrder: "恢复智能排序",
    boardRestoreSmartOrderDone: "已恢复智能排序",
    boardDeleted: "看板已删除",
    boardUpdated: "看板名称已更新",
    boardItemAdded: "已加入当前看板",
    boardItemRemoved: "已从看板移出",
    save: "保存",
    boardName: "看板名称",
    boardEmpty: "还没有看板。",
    boardViewerHint: "仅管理员可创建看板。",
    boardLimitReached: "看板数量已达上限，最多 20 个。",
    boardItemLimitReached: "单个看板项目数量已达上限，最多 25 个。",
    liveBoardsSubtitle: "为升级窗口创建实时看板，集中查看已有监控项和仅属于看板的临时监控项。",
    boardsCatalog: "看板列表",
    boardDetail: "看板详情",
    noBoardSelected: "未选择看板",
    boardItemsAttachedOne: "个项目",
    boardItemsAttachedMany: "个项目",
    refreshCatalog: "刷新目录",
    addBoardItem: "添加看板项目",
    boardItemType: "项目类型",
    boardMonitorCount: "监控项总数",
    boardHealthyCount: "成功总数",
    boardLiveAction: "全屏模式",
    boardNoRows: "还没有实时看板。",
    liveBoardBack: "返回首页",
    liveBoardBackToBoards: "返回看板列表",
    liveBoardNow: "实时检测中",
    liveBoardEmpty: "还没有看板项目。",
    existingMonitor: "已有监控项",
    boardCreateMonitor: "新增监控项",
    boardRemove: "移出",
    noMonitorsAvailable: "暂无可选监控项",
    addItem: "添加项目",
    boardStatusSuccess: "成功",
    boardStatusWarning: "需关注",
    boardStatusFailure: "失败",
    boardStatusUnknown: "未知",
    deletedMonitorTitle: "已删除监控项",
    deletedMonitorSubtitle: "这个看板项目仍然引用了一个已经不存在的监控项。",
    deletedMonitorError: "该监控项已从监控项列表中删除。",
    disabledMonitorTitle: "已禁用监控项",
    disabledMonitorSubtitle: "这个看板项目引用了一个已被禁用的监控项。",
    disabledMonitorError: "该监控项已被禁用，不再参与调度与刷新。",
    monitorStatusAll: "全部状态",
    monitorStatusDegraded: "异常",
    monitorStatusSuccess: "成功",
    monitorStatusWarning: "告警",
    monitorStatusFailure: "失败",
    monitorStatusUnknown: "未知",
    monitorStatusDisabled: "已禁用",
    monitorStatusFilter: "状态筛选",
    monitorGroupFilter: "分组筛选",
    monitorSort: "排序方式",
    sortAvgLatencyHighToLow: "平均延迟从高到低",
    sortAvgLatencyLowToHigh: "平均延迟从低到高",
    sortNone: "默认顺序",
    sortAscending: "正序",
    sortDescending: "倒序",
    viewMore: "查看更多",
    collapse: "收起",
    paginationPageSummary: "第 {current} / {total} 页",
    paginationLastPage: "末页",
    monitorHistorySortField: "历史字段",
    monitorHistorySortDirection: "历史顺序",
    boardMetricSuccessRate: "成功率",
    boardMetricAvgLatency: "均值",
    boardStartedAt: "开始时间",
    refreshing: "同步中",
    boardNoItems: "还没有看板项目。",
    boardExampleName: "Redis 端口",
    boardExampleGroup: "缓存",
    boardExampleWindow: "升级窗口",
    cancel: "取消",
    auditLogsTitle: "审计日志",
    auditLogsSubtitle: "查看登录、监控项变更和开发者工具使用等安全相关操作记录。",
    systemHealthTitle: "系统自检",
    systemHealthSubtitle: "查看平台自身健康、调度压力、实时出站请求，并支持手动触发自检。",
    systemHealthRunCheck: "立即执行系统自检",
    systemHealthRefresh: "刷新状态",
    systemHealthLatestCheck: "最新自检结果",
    systemHealthOverview: "平台概览",
    systemHealthLiveRequests: "执行中请求",
    systemHealthRecentRequests: "最近完成请求",
    systemHealthUpcomingRequests: "即将发送请求",
    systemHealthDiagnostics: "诊断信息",
    systemHealthApi: "API 服务",
    systemHealthDatabase: "数据库",
    systemHealthScheduler: "调度器",
    systemHealthMonitorCount: "监控项数量",
    systemHealthBoardCount: "看板数量",
    systemHealthQueuedRequests: "排队请求",
    systemHealthInFlightRequests: "执行中请求",
    systemHealthOverdueRequests: "逾期请求",
    systemHealthSchedulerDrift: "调度漂移",
    systemHealthLastSchedulerRun: "最近一次调度",
    systemHealthLastSuccessfulProbe: "最近一次成功探测",
    systemHealthNoRequests: "当前没有可见的执行中请求。",
    systemHealthNoUpcoming: "未来 60 秒内没有计划发送的请求。",
    systemHealthNoDiagnostics: "当前还没有诊断数据。",
    systemHealthStageAverages: "阶段均值",
    systemHealthStageMaxima: "阶段峰值",
    systemHealthQueue: "queue",
    systemHealthExecution: "exec",
    systemHealthPersist: "persist",
    systemHealthTotal: "total",
    auditAction: "操作",
    actor: "操作人",
    time: "时间",
    outcome: "结果",
    details: "详情",
    target: "目标",
    search: "搜索",
    searchAuditLogsPlaceholder: "搜索操作人、动作或目标",
    filterOutcome: "结果",
    allOutcomes: "全部结果",
    outcomeSuccessLabel: "成功",
    outcomeFailureLabel: "失败",
    outcomeBlockedLabel: "阻止",
    exportCsv: "导出 CSV"
  }
};

const AppContext = createContext<AppContextValue | null>(null);

const readStoredLocale = (): AppLocale =>
  typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEYS.locale) === "en"
    ? "en"
    : "zh";

const readStoredTheme = (): AppTheme =>
  typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEYS.theme) === "dark"
    ? "dark"
    : "light";

export function AppProviders({ children }: PropsWithChildren) {
  const [locale, setLocale] = useState<AppLocale>(readStoredLocale);
  const [theme, setTheme] = useState<AppTheme>(readStoredTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    window.localStorage.setItem(STORAGE_KEYS.locale, locale);
  }, [locale]);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      theme,
      setLocale,
      setTheme,
      t: (key) => messages[locale][key]
    }),
    [locale, theme]
  );

  return (
    <AppContext.Provider value={value}>
      <ConfigProvider
        theme={{
          algorithm: theme === "dark" ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
          token: {
            colorPrimary: theme === "dark" ? "#2e8087" : "#116f76",
            colorBgBase: theme === "dark" ? "#09121e" : "#EEF3F8",
            colorTextBase: theme === "dark" ? "#e5edf7" : "#1B2A41",
            colorBorder: theme === "dark" ? "#23324d" : "#DCE5EF",
            colorSplit: theme === "dark" ? "#1a2436" : "#E3EAF2",
            fontFamily: "Inter, Manrope, ui-sans-serif, system-ui, sans-serif",
            borderRadius: 14,
            borderRadiusLG: 24,
            fontSize: 14,
            controlHeight: 42
          },
          components: {
            Card: {
              bodyPadding: 16,
              headerHeight: 40
            },
            Table: {
              cellPaddingBlock: 10,
              cellPaddingInline: 12,
              headerBorderRadius: 12,
              headerBg: theme === "dark" ? "#111827" : "#FFFFFF",
              rowHoverBg: theme === "dark" ? "#0f172a" : "#F8F9FA"
            },
            Input: {
              inputFontSize: 14
            },
            Menu: {
              itemHeight: 40,
              itemBorderRadius: 10,
              itemSelectedBg: theme === "dark" ? "#1f2937" : "#F6F7F8",
              itemSelectedColor: theme === "dark" ? "#e5e7eb" : "#1F2937",
              itemColor: theme === "dark" ? "#94a3b8" : "#4B5563"
            },
            Segmented: {
              itemColor: theme === "dark" ? "#94a3b8" : "#6B7280",
              itemSelectedBg: theme === "dark" ? "#1f2937" : "#FFFFFF",
              itemSelectedColor: theme === "dark" ? "#f8fafc" : "#1F2937",
              trackBg: theme === "dark" ? "#0f172a" : "#F5F6F7",
              trackPadding: 4
            },
            Layout: {
              headerBg: "transparent",
              siderBg: "transparent",
              bodyBg: "transparent"
            },
            Descriptions: {
              labelColor: theme === "dark" ? "#94a3b8" : "#6B7280",
              contentColor: theme === "dark" ? "#f8fafc" : "#1F2937"
            },
            Tag: {
              defaultBg: theme === "dark" ? "#1f2937" : "#F3F4F6",
              defaultColor: theme === "dark" ? "#e5e7eb" : "#4B5563"
            }
          }
        }}
      >
        <AntdApp>
          <GlobalFeedbackBridge />
          {children}
        </AntdApp>
      </ConfigProvider>
    </AppContext.Provider>
  );
}

export function useAppPreferences() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppPreferences must be used within AppProviders");
  }

  return context;
}

function GlobalFeedbackBridge() {
  const { message } = AntdApp.useApp();
  const { locale, t } = useAppPreferences();

  useEffect(() => {
    const handleUnauthorized = () => {
      showErrorToast(message, t("sessionExpired"));
    };

    const handleHttpError = (event: Event) => {
      const detail = (event as CustomEvent<{ status?: number; message?: string; retryAfterSeconds?: number }>).detail;

      if (detail?.status === 401) {
        return;
      }

      if (detail?.status === 429) {
        const suffix =
          typeof detail.retryAfterSeconds === "number"
            ? locale === "zh"
              ? `（${detail.retryAfterSeconds} 秒后重试）`
              : ` (retry in ${detail.retryAfterSeconds}s)`
            : "";
        showErrorToast(message, `${t("rateLimitReached")}${suffix}`);
        return;
      }

      if (detail?.status === 403) {
        const normalizedMessage = (detail.message ?? "").trim().toLowerCase();
        const content =
          normalizedMessage === "target is not allowed"
            ? t("apiConsoleTargetNotAllowed")
            : normalizedMessage === "authentication required"
              ? t("apiConsoleAuthRequired")
              : t("permissionDenied");
        showErrorToast(message, content);
        return;
      }

      if ((detail?.message ?? "").trim().toLowerCase() === "target is not allowed") {
        showErrorToast(message, t("apiConsoleTargetNotAllowed"));
      }
    };

    window.addEventListener("apitest:unauthorized", handleUnauthorized);
    window.addEventListener("apitest:http-error", handleHttpError as EventListener);

    return () => {
      window.removeEventListener("apitest:unauthorized", handleUnauthorized);
      window.removeEventListener("apitest:http-error", handleHttpError as EventListener);
    };
  }, [locale, message, t]);

  return null;
}
