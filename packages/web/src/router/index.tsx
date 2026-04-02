import { Alert, Card, Spin } from "antd";
import { Suspense, lazy, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useParams } from "react-router-dom";
import { useAppPreferences } from "../context/app-provider";
import { useAuth } from "../context/auth-provider";
import { DashboardPage } from "../pages/dashboard-page";
import { MonitorListPage } from "../pages/monitor-list-page";
import { ApiError } from "../services/http";
import { fetchBoardDetail, fetchBoards } from "../services/boards";
import type { BoardDefinition, BoardDetail, BoardItemSource } from "../types/boards";

const BoardsPage = lazy(async () => import("../pages/boards-page").then((module) => ({ default: module.BoardsPage })));
const LiveBoardScreenPage = lazy(async () =>
  import("../pages/live-board-screen-page").then((module) => ({ default: module.LiveBoardScreenPage }))
);
const SecurityRulesPage = lazy(async () =>
  import("../pages/security-rules-page").then((module) => ({ default: module.SecurityRulesPage }))
);
const SystemHealthPage = lazy(async () =>
  import("../pages/system-health-page").then((module) => ({ default: module.SystemHealthPage }))
);
const ConfigPage = lazy(async () => import("../pages/config-page").then((module) => ({ default: module.ConfigPage })));
const AuditLogsPage = lazy(async () =>
  import("../pages/audit-logs-page").then((module) => ({ default: module.AuditLogsPage }))
);
const ApiConsolePage = lazy(async () =>
  import("../pages/api-console-page").then((module) => ({ default: module.ApiConsolePage }))
);
const MonitorDetailPage = lazy(async () =>
  import("../pages/monitor-detail-page").then((module) => ({ default: module.MonitorDetailPage }))
);

export function AppRoutes() {
  const { user } = useAuth();

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/monitors" element={<MonitorListPage />} />
        <Route path="/monitors/:id" element={<MonitorDetailPage />} />
        <Route path="/boards" element={<BoardsPage />} />
        <Route path="/boards/:id/live" element={<LiveBoardScreenPage />} />
        <Route path="/boards/:id" element={<BoardDetailPage />} />
        <Route path="/security-rules" element={<SecurityRulesPage />} />
        <Route
          path="/system-health"
          element={user?.role === "admin" ? <SystemHealthPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/config"
          element={user?.role === "admin" ? <ConfigPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/config/:id"
          element={user?.role === "admin" ? <ConfigPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/audit-logs"
          element={user?.role === "admin" ? <AuditLogsPage /> : <Navigate to="/" replace />}
        />
        <Route path="/tools/api-console" element={<ApiConsolePage />} />
      </Routes>
    </Suspense>
  );
}

function RouteFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center">
      <Spin size="large" />
    </div>
  );
}

function BoardsIndexPage() {
  const { t } = useAppPreferences();
  const [boards, setBoards] = useState<BoardDefinition[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void fetchBoards()
      .then((value) => {
        if (cancelled) {
          return;
        }

        setBoards(value);
        setError(null);
      })
      .catch((value: unknown) => {
        if (cancelled) {
          return;
        }

        setError(value instanceof Error ? value.message : "Unable to load boards");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return <Alert type="error" message={error} />;
  }

  if (!boards) {
    return <Spin size="large" />;
  }

  return (
    <div className="space-y-4">
      <div className="page-header-block">
        <h1 className="page-heading">{t("liveBoards")}</h1>
        <p className="page-description max-w-3xl">
          Track live upgrade windows with mixed monitor and ad hoc checks.
        </p>
      </div>
      <Card className="surface-card">
        {boards.length === 0 ? (
          <p>No boards yet</p>
        ) : (
          <ul className="space-y-3">
            {boards.map((board) => (
              <li key={board.id} className="flex items-center justify-between gap-3">
                <Link to={`/boards/${board.id}`}>{board.name}</Link>
                <span className="text-xs text-gray-500">{board.createdAt}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function BoardDetailPage() {
  const { id } = useParams();
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      return;
    }

    let cancelled = false;

    setBoard(null);
    setNotFound(false);
    setError(null);

    void fetchBoardDetail(id)
      .then((value) => {
        if (cancelled) {
          return;
        }

        setBoard(value);
      })
      .catch((value: unknown) => {
        if (cancelled) {
          return;
        }

        if (value instanceof ApiError && value.status === 404) {
          setNotFound(true);
          return;
        }

        setError(value instanceof Error ? value.message : "Unable to load board");
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) {
    return <Alert type="error" message={error} />;
  }

  if (notFound) {
    return <Alert type="warning" message="Board not found" />;
  }

  if (!board) {
    return <Spin size="large" />;
  }

  return (
    <div className="space-y-4">
      <div className="page-header-block">
        <h1 className="page-heading">{board.name}</h1>
        <p className="page-description max-w-3xl">Board detail view.</p>
      </div>
      <Card className="surface-card">
        {board.items.length === 0 ? (
          <p>No items yet</p>
        ) : (
          <ul className="space-y-3">
            {board.items.map((item) => (
              <li key={item.id} className="rounded border p-3">
                <div className="font-medium">
                  {describeBoardItemSource(item.source)}
                </div>
                <div className="text-sm text-gray-600">
                  {item.latestProbeResult
                    ? `${item.latestProbeResult.status} at ${item.latestProbeResult.startedAt}`
                    : "No probe results yet"}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function describeBoardItemSource(source: BoardItemSource) {
  if (source.type === "monitor") {
    return `Monitor ${source.monitorId}`;
  }

  if (source.type === "http") {
    return `HTTP ${source.name} (${source.url})`;
  }

  return `TCP ${source.name} (${source.host}:${source.port})`;
}
