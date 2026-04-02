import cors from "cors";
import { execFile } from "node:child_process";
import express from "express";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { z } from "zod";
import { ProbeScheduler, type ProbeTransport } from "./domain/probe-scheduler.js";
import {
  SystemObservability,
  type SystemCheckStatus,
  type SystemSelfCheckItem
} from "./domain/system-observability.js";
import {
  BoardItemLimitExceededError,
  BoardLimitExceededError,
  DuplicateMonitorNameError,
  MAX_BOARD_ITEMS,
  MAX_BOARDS,
  MAX_MONITORS,
  MAX_MONITOR_TIMEOUT_MS,
  MIN_MONITOR_INTERVAL_SECONDS,
  MIN_MONITOR_TIMEOUT_MS,
  MonitorLimitExceededError,
  MonitorStore
} from "./domain/store.js";
import {
  MAX_BOARD_NAME_LENGTH,
  MAX_MONITOR_GROUP_NAME_LENGTH,
  MAX_MONITOR_HOST_LENGTH,
  MAX_MONITOR_NAME_LENGTH,
  MAX_MONITOR_URL_LENGTH,
  MAX_USERNAME_LENGTH
} from "./domain/limits.js";
import type { AuthUser, HttpMethod, MonitorDefinition } from "./domain/types.js";
import {
  assertAllowedHttpTarget,
  assertAllowedResolvedHttpTarget,
  assertAllowedResolvedTcpTarget,
  assertAllowedTcpTarget,
  DisallowedNetworkTargetError,
  resolveHostAddresses
} from "./security/network-policy.js";
import { FixedWindowRateLimiter, type RateLimitRule } from "./security/rate-limit.js";

const httpMonitorSchema = z.object({
  type: z.literal("http"),
  name: z.string().trim().min(1).max(MAX_MONITOR_NAME_LENGTH),
  groupName: z.string().trim().min(1).max(MAX_MONITOR_GROUP_NAME_LENGTH),
  enabled: z.boolean().optional().default(true),
  url: z.string().trim().max(MAX_MONITOR_URL_LENGTH).url(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"] satisfies [HttpMethod, ...HttpMethod[]]),
  followRedirects: z.boolean().optional().default(false),
  latencyWarningThresholdMs: z.number().int().positive().optional(),
  intervalSeconds: z.number().int().min(MIN_MONITOR_INTERVAL_SECONDS),
  timeoutMs: z.number().int().min(MIN_MONITOR_TIMEOUT_MS).max(MAX_MONITOR_TIMEOUT_MS),
  expectedStatusCodes: z.array(z.number().int()).min(1),
  headers: z.record(z.string()).optional(),
  body: z.string().optional()
});

const tcpMonitorSchema = z.object({
  type: z.literal("tcp"),
  name: z.string().trim().min(1).max(MAX_MONITOR_NAME_LENGTH),
  groupName: z.string().trim().min(1).max(MAX_MONITOR_GROUP_NAME_LENGTH),
  enabled: z.boolean().optional().default(true),
  host: z.string().trim().min(1).max(MAX_MONITOR_HOST_LENGTH),
  port: z.number().int().positive().max(65535),
  intervalSeconds: z.number().int().min(MIN_MONITOR_INTERVAL_SECONDS),
  timeoutMs: z.number().int().min(MIN_MONITOR_TIMEOUT_MS).max(MAX_MONITOR_TIMEOUT_MS)
});

const monitorSchema = z.discriminatedUnion("type", [httpMonitorSchema, tcpMonitorSchema]);

const httpApiConsoleRequestSchema = z.object({
  type: z.literal("http").default("http"),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"] satisfies [HttpMethod, ...HttpMethod[]]),
  url: z.string().trim().max(MAX_MONITOR_URL_LENGTH).url().refine((value) => /^https?:\/\//.test(value), {
    message: "URL must start with http:// or https://"
  }),
  followRedirects: z.boolean().optional().default(false),
  headers: z.record(z.string()).optional(),
  body: z.string().optional(),
  timeoutMs: z.number().int().min(MIN_MONITOR_TIMEOUT_MS).max(MAX_MONITOR_TIMEOUT_MS).optional()
});

const tcpApiConsoleRequestSchema = z.object({
  type: z.literal("tcp"),
  host: z.string().trim().min(1).max(MAX_MONITOR_HOST_LENGTH),
  port: z.number().int().positive().max(65535),
  timeoutMs: z.number().int().min(MIN_MONITOR_TIMEOUT_MS).max(MAX_MONITOR_TIMEOUT_MS).optional()
});

const apiConsoleRequestSchema = z.discriminatedUnion("type", [
  httpApiConsoleRequestSchema,
  tcpApiConsoleRequestSchema
]);

const loginSchema = z.object({
  username: z.string().trim().min(1).max(MAX_USERNAME_LENGTH),
  password: z.string().min(1)
});

const boardSchema = z.object({
  name: z.string().trim().min(1).max(MAX_BOARD_NAME_LENGTH)
});

const boardOrderSchema = z.object({
  orderedIds: z.array(z.string().trim().min(1)).min(1)
});

const boardItemSourceSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("monitor"),
    monitorId: z.string().trim().min(1)
  }),
  z.object({
    type: z.literal("http"),
    name: z.string().trim().min(1).max(MAX_MONITOR_NAME_LENGTH),
    groupName: z.string().trim().min(1).max(MAX_MONITOR_GROUP_NAME_LENGTH),
    url: z.string().trim().max(MAX_MONITOR_URL_LENGTH).url().refine((value) => /^https?:\/\//.test(value), {
      message: "URL must start with http:// or https://"
    }),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"] satisfies [HttpMethod, ...HttpMethod[]]),
    followRedirects: z.boolean().optional().default(false),
    intervalSeconds: z.number().int().min(MIN_MONITOR_INTERVAL_SECONDS),
    timeoutMs: z.number().int().min(MIN_MONITOR_TIMEOUT_MS).max(MAX_MONITOR_TIMEOUT_MS),
    expectedStatusCodes: z.array(z.number().int()).min(1).default([200]),
    headers: z.record(z.string()).optional(),
    body: z.string().optional()
  }),
  z.object({
    type: z.literal("tcp"),
    name: z.string().trim().min(1).max(MAX_MONITOR_NAME_LENGTH),
    groupName: z.string().trim().min(1).max(MAX_MONITOR_GROUP_NAME_LENGTH),
    host: z.string().trim().min(1).max(MAX_MONITOR_HOST_LENGTH),
    port: z.number().int().positive().max(65535),
    intervalSeconds: z.number().int().min(MIN_MONITOR_INTERVAL_SECONDS),
    timeoutMs: z.number().int().min(MIN_MONITOR_TIMEOUT_MS).max(MAX_MONITOR_TIMEOUT_MS)
  })
]);

const boardItemSchema = z.object({
  source: boardItemSourceSchema
});

type CreateAppOptions = {
  databaseFile?: string;
  databaseUrl?: string;
  pool?: Pool;
  enableScheduler?: boolean;
  enableAuth?: boolean;
  schedulerTickMs?: number;
  schedulerMonitorConcurrency?: number;
  schedulerBoardItemConcurrency?: number;
  probeTransport?: ProbeTransport;
  hostResolver?: typeof resolveHostAddresses;
};

type HttpRequestResult = {
  status: number;
  statusText: string;
  ok: boolean;
  headers: Record<string, string>;
  bodyText: string;
};

const execFileAsync = promisify(execFile);

export const createApp = ({
  databaseFile,
  databaseUrl,
  pool,
  enableScheduler = false,
  enableAuth = true,
  schedulerTickMs,
  schedulerMonitorConcurrency,
  schedulerBoardItemConcurrency,
  probeTransport,
  hostResolver = resolveHostAddresses
}: CreateAppOptions = {}) => {
  const app = express();
  const store = new MonitorStore({ databaseFile, databaseUrl, pool });
  const systemObservability = new SystemObservability();
  const scheduler = new ProbeScheduler(store, probeTransport ?? createHttpProbeTransport(hostResolver), {
    tickMs: schedulerTickMs,
    observability: systemObservability,
    maxConcurrentMonitors: schedulerMonitorConcurrency ?? parsePositiveInt(process.env.SCHEDULER_MONITOR_CONCURRENCY, 4),
    maxConcurrentBoardItems:
      schedulerBoardItemConcurrency ?? parsePositiveInt(process.env.SCHEDULER_BOARD_ITEM_CONCURRENCY, 4)
  });
  const rateLimiter = new FixedWindowRateLimiter();

  app.use(
    cors({
      origin: true,
      credentials: true
    })
  );
  app.use(express.json());

  app.use(async (_request, _response, next) => {
    await store.waitUntilReady();
    next();
  });

  app.use(async (request, response, next) => {
    if (!enableAuth) {
      next();
      return;
    }

    const sessionId = readCookie(request.headers.cookie, SESSION_COOKIE_NAME);
    if (sessionId) {
      const user = await store.getUserBySessionId(sessionId, getSessionExpiryDate());
      if (user) {
        requestContext(request).user = user;
      }
    }

    if (isPublicRoute(request.method, request.path)) {
      next();
      return;
    }

    const user = requestContext(request).user;
    if (!user) {
      response.status(401).json({ message: "Authentication required" });
      return;
    }

    if (requiresAdminRole(request.method, request.path) && user.role !== "admin") {
      response.status(403).json({ message: "Admin role required" });
      return;
    }

    next();
  });

  if (enableScheduler) {
    scheduler.start();
  }

  app.get("/health", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.get("/health/live", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.get("/health/ready", async (_request, response) => {
    try {
      await store.ping();
      response.status(200).json({ status: "ok" });
    } catch {
      response.status(503).json({ status: "error" });
    }
  });

  app.get("/api/boards", async (_request, response) => {
    response.status(200).json(await store.listBoards());
  });

  app.get("/api/boards/summary", async (_request, response) => {
    response.status(200).json(await store.listBoardSummaries());
  });

  app.post("/api/boards", async (request, response) => {
    try {
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(BOARD_CREATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
        )
      ) {
        return;
      }
      const payload = boardSchema.parse(request.body);
      const board = await store.createBoard(payload);

      if (!board) {
        response.status(400).json({ message: "Invalid board payload" });
        return;
      }

      response.status(201).json(board);
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid board payload", issues: error.issues });
        return;
      }

      if (error instanceof BoardLimitExceededError) {
        response.status(409).json({ message: `Board limit reached. Maximum ${MAX_BOARDS} boards.` });
        return;
      }

      throw error;
    }
  });

  app.put("/api/boards/order", async (request, response) => {
    try {
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(BOARD_UPDATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
        )
      ) {
        return;
      }

      const payload = boardOrderSchema.parse(request.body);
      response.status(200).json(await store.reorderBoards(payload.orderedIds));
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid board order payload", issues: error.issues });
        return;
      }

      throw error;
    }
  });

  app.delete("/api/boards/order", async (request, response) => {
    if (
      !enforceRateLimit(
        response,
        rateLimiter.check(BOARD_UPDATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
      )
    ) {
      return;
    }

    response.status(200).json(await store.resetBoardOrder());
  });

  app.put("/api/boards/:id", async (request, response) => {
    try {
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(BOARD_UPDATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
        )
      ) {
        return;
      }
      const payload = boardSchema.parse(request.body);
      const board = await store.updateBoard(request.params.id, payload);
      if (!board) {
        response.status(404).json({ message: "Board not found" });
        return;
      }

      response.status(200).json(board);
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid board payload", issues: error.issues });
        return;
      }

      throw error;
    }
  });

  app.delete("/api/boards/:id", async (request, response) => {
    if (
      !enforceRateLimit(
        response,
        rateLimiter.check(BOARD_DELETE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
      )
    ) {
      return;
    }
    const board = await store.getBoardDetail(request.params.id);
    if (!board) {
      response.status(404).json({ message: "Board not found" });
      return;
    }

    board.items.forEach((item) => {
      scheduler.unregisterBoardItem(item.id);
    });

    const deleted = await store.deleteBoard(request.params.id);
    if (!deleted) {
      response.status(404).json({ message: "Board not found" });
      return;
    }

    response.status(204).send();
  });

  app.get("/api/boards/:id", async (request, response) => {
    const board = await store.getBoardDetail(request.params.id);
    if (!board) {
      response.status(404).json({ message: "Board not found" });
      return;
    }

    response.status(200).json(board);
  });

  app.get("/api/boards/:id/items/:itemId", async (request, response) => {
    const boardItem = await store.getBoardItemDetail(request.params.id, request.params.itemId);
    if (!boardItem) {
      response.status(404).json({ message: "Board item not found" });
      return;
    }

    response.status(200).json(boardItem);
  });

  app.post("/api/boards/:id/items", async (request, response) => {
    try {
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(BOARD_ITEM_CREATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
        )
      ) {
        return;
      }
      const payload = boardItemSchema.parse(request.body);
      const board = await store.getBoardDetail(request.params.id);
      if (!board) {
        response.status(404).json({ message: "Board not found" });
        return;
      }

      if (payload.source.type === "tcp") {
        await assertAllowedResolvedTcpTarget(payload.source.host, hostResolver);
      } else if (payload.source.type === "http") {
        await assertAllowedResolvedHttpTarget(payload.source.url, hostResolver);
      }

      const item = await store.addBoardItem(request.params.id, payload);
      if (!item) {
        response.status(400).json({ message: "Invalid board item payload" });
        return;
      }

      if (item.source.type === "tcp" || item.source.type === "http") {
        await scheduler.runNowBoardItem(item);
        if (enableScheduler) {
          scheduler.registerBoardItem(item, false);
        }
      }

      response.status(201).json(item);
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid board item payload", issues: error.issues });
        return;
      }

      if (error instanceof BoardItemLimitExceededError) {
        response.status(409).json({ message: `Board item limit reached. Maximum ${MAX_BOARD_ITEMS} items per board.` });
        return;
      }

      if (error instanceof DisallowedNetworkTargetError) {
        response.status(403).json({ message: error.message });
        return;
      }

      throw error;
    }
  });

  app.delete("/api/boards/:id/items/:itemId", async (request, response) => {
    if (
      !enforceRateLimit(
        response,
        rateLimiter.check(BOARD_ITEM_DELETE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
      )
    ) {
      return;
    }
    const board = await store.getBoardDetail(request.params.id);
    if (!board) {
      response.status(404).json({ message: "Board not found" });
      return;
    }

    const boardItem = board.items.find((item) => item.id === request.params.itemId);
    const deleted = await store.deleteBoardItem(request.params.id, request.params.itemId);
    if (!deleted) {
      response.status(404).json({ message: "Board item not found" });
      return;
    }

    if (boardItem?.source.type === "tcp" || boardItem?.source.type === "http") {
      scheduler.unregisterBoardItem(boardItem.id);
    }

    response.status(204).send();
  });

  app.post("/api/auth/login", async (request, response) => {
    try {
      const payload = loginSchema.parse(request.body);
      const normalizedUsername = normalizeUsernameForLogin(payload.username);
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(LOGIN_RATE_LIMIT_RULE, [getClientIp(request), normalizedUsername])
        )
      ) {
        return;
      }
      const user = await store.authenticateUser(payload.username, payload.password);

      if (!user) {
        await writeAuditLog(store, {
          action: "auth.login",
          username: payload.username,
          outcome: "failure",
          ipAddress: getClientIp(request),
          details: {
            reason: "invalid_credentials"
          }
        });
        response.status(401).json({ message: "Invalid username or password" });
        return;
      }

      const sessionId = await store.createSession(user.id, getSessionExpiryDate());
      response.setHeader("Set-Cookie", buildSessionCookie(sessionId));
      await writeAuditLog(store, {
        action: "auth.login",
        user,
        outcome: "success",
        ipAddress: getClientIp(request)
      });
      response.status(200).json({
        user: {
          username: user.username,
          role: user.role
        }
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid login payload", issues: error.issues });
        return;
      }

      throw error;
    }
  });

  app.post("/api/auth/logout", async (request, response) => {
    const sessionId = readCookie(request.headers.cookie, SESSION_COOKIE_NAME);
    const user = requestContext(request).user;
    if (sessionId) {
      await store.deleteSession(sessionId);
    }

    if (user) {
      await writeAuditLog(store, {
        action: "auth.logout",
        user,
        outcome: "success",
        ipAddress: getClientIp(request)
      });
    }

    response.setHeader("Set-Cookie", clearSessionCookie());
    response.status(204).send();
  });

  app.get("/api/auth/me", (request, response) => {
    const user = requestContext(request).user;
    if (!user) {
      response.status(401).json({ message: "Authentication required" });
      return;
    }

    response.status(200).json({
      user: {
        username: user.username,
        role: user.role
      }
    });
  });

  app.get("/api/dashboard", async (_request, response) => {
    response.json(await store.getDashboard());
  });

  app.get("/api/system/health", async (_request, response) => {
    const schedulerSnapshot = await scheduler.getSystemSnapshot();
    const requests = systemObservability.listRequestSnapshot(schedulerSnapshot.upcoming);
    const [boards, monitors, probeActivity, databaseStatus] = await Promise.all([
      store.listBoards(),
      store.listMonitorDefinitions(),
      store.getLatestProbeActivity(),
      getDatabaseStatus(store)
    ]);

    response.status(200).json({
      summary: {
        apiStatus: "healthy",
        databaseStatus,
        schedulerStatus: schedulerSnapshot.status,
        monitorCount: monitors.length,
        boardCount: boards.length,
        queuedRequestCount: schedulerSnapshot.queuedCount,
        inFlightRequestCount: schedulerSnapshot.inFlightCount,
        overdueRequestCount: schedulerSnapshot.overdueCount,
        lastSchedulerRunAt: schedulerSnapshot.lastTickCompletedAt,
        lastSuccessfulProbeAt: probeActivity.latestSuccessfulProbeAt,
        schedulerDriftMs: Math.max(0, schedulerSnapshot.lastTickDurationMs - schedulerSnapshot.tickMs)
      },
      diagnostics: systemObservability.getDiagnostics(),
      latestSelfCheck: systemObservability.getLatestSelfCheck(),
      requests
    });
  });

  app.get("/api/system/requests", async (_request, response) => {
    const schedulerSnapshot = await scheduler.getSystemSnapshot();
    response.status(200).json(systemObservability.listRequestSnapshot(schedulerSnapshot.upcoming));
  });

  app.post("/api/system/self-check", async (_request, response) => {
    const result = await runSystemSelfCheck(store, scheduler);
    systemObservability.setLatestSelfCheck(result);
    response.status(200).json(result);
  });

  app.get("/api/monitors", async (_request, response) => {
    response.json(await store.listMonitors());
  });

  app.get("/api/monitors/:id", async (request, response) => {
    const page = parsePositiveInt(request.query.page, 1);
    const pageSize = parsePositiveInt(request.query.pageSize, 10);
    const sortBy = request.query.sortBy === "durationMs" ? "durationMs" : "startedAt";
    const sortDirection = request.query.sortDirection === "asc" ? "asc" : "desc";
    const monitor = await store.getMonitorWithRecentResults(request.params.id, page, pageSize, sortBy, sortDirection);
    if (!monitor) {
      response.status(404).json({ message: "Monitor not found" });
      return;
    }

    response.json(monitor);
  });

  app.get("/api/tools/history", async (request, response) => {
    const currentUser = requestContext(request).user;
    if (!currentUser) {
      response.status(401).json({ message: "Authentication required" });
      return;
    }

    const page = parsePositiveInt(request.query.page, 1);
    const pageSize = parsePositiveInt(request.query.pageSize, 5);
    response.status(200).json(await store.listApiConsoleHistory(currentUser.id, page, pageSize));
  });

  app.get("/api/audit-logs", async (_request, response) => {
    response.status(200).json({
      logs: await store.listAuditLogs()
    });
  });

  app.post("/api/tools/request", async (request, response) => {
    let trackedRequest: ReturnType<SystemObservability["startRequest"]> | null = null;

    try {
      const payload = apiConsoleRequestSchema.parse(request.body);
      const currentUser = requestContext(request).user;
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(getToolsRateLimitRule(currentUser?.role), [currentUser?.id, getClientIp(request)])
        )
      ) {
        return;
      }

      if (payload.type === "tcp") {
        trackedRequest = systemObservability.startRequest({
          sourceType: "api_console",
          label: `TCP ${payload.host}:${payload.port}`,
          target: `${payload.host}:${payload.port}`,
          method: "TCP"
        });
        await assertAllowedResolvedTcpTarget(payload.host, hostResolver);
        const result = await probeTcpMonitor(payload.host, payload.port, payload.timeoutMs ?? 5000);
        const responsePayload = {
          kind: "tcp" as const,
          status: 200,
          statusText: "TCP Connected",
          durationMs: result.durationMs,
          ok: true,
          headers: {},
          bodyText: "",
          target: `${payload.host}:${payload.port}`
        };
        if (currentUser) {
          const persistStartedAtMs = Date.now();
          await store.insertApiConsoleHistory(
            currentUser.id,
            "tcp",
            {
              host: payload.host,
              port: payload.port,
              timeoutMs: payload.timeoutMs ?? 5000
            },
            responsePayload
          );
          trackedRequest.complete({
            status: "success",
            statusCode: 200,
            executionMs: result.durationMs,
            persistMs: Date.now() - persistStartedAtMs
          });
        } else {
          trackedRequest.complete({
            status: "success",
            statusCode: 200,
            executionMs: result.durationMs,
            persistMs: 0
          });
        }
        await writeAuditLog(store, {
          action: "tools.request",
          user: currentUser,
          target: `${payload.host}:${payload.port}`,
          outcome: "success",
          ipAddress: getClientIp(request),
          details: {
            type: "tcp"
          }
        });
        response.status(200).json(responsePayload);
        return;
      }

      const controller = new AbortController();
      const timeoutMs = payload.timeoutMs ?? 10000;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();
      trackedRequest = systemObservability.startRequest({
        sourceType: "api_console",
        label: `${payload.method} ${payload.url}`,
        target: payload.url,
        method: payload.method,
        redirectEnabled: payload.followRedirects
      });

      try {
        if (currentUser?.role === "viewer" && payload.method !== "GET") {
          await writeAuditLog(store, {
            action: "tools.request",
            user: currentUser,
            target: payload.url,
            outcome: "blocked",
            ipAddress: getClientIp(request),
            details: {
              reason: "viewer_http_method_restricted",
              method: payload.method
            }
          });
          response.status(403).json({ message: "Viewer role only allows GET requests in HTTP mode" });
          trackedRequest.complete({
            status: "blocked",
            errorMessage: "Viewer role only allows GET requests in HTTP mode"
          });
          return;
        }

        await assertAllowedResolvedHttpTarget(payload.url, hostResolver);
      const upstreamResponse = await performHttpRequest(payload.url, {
        method: payload.method,
        headers: payload.headers,
        body: canSendBody(payload.method) ? payload.body : undefined,
        signal: controller.signal,
        preferCurl: true,
        timeoutMs,
        followRedirects: payload.followRedirects
      });
        assertResponseBodyWithinLimit(upstreamResponse.bodyText);
        await writeAuditLog(store, {
          action: "tools.request",
          user: currentUser,
          target: payload.url,
          outcome: "success",
          ipAddress: getClientIp(request),
          details: {
            type: "http",
            method: payload.method,
            status: upstreamResponse.status
          }
        });
        const responsePayload = {
          kind: "http",
          status: upstreamResponse.status,
          statusText: upstreamResponse.statusText,
          durationMs: Date.now() - startedAt,
          ok: upstreamResponse.ok,
          headers: upstreamResponse.headers,
          bodyText: upstreamResponse.bodyText,
          target: payload.url
        };
        if (currentUser) {
          const persistStartedAtMs = Date.now();
          await store.insertApiConsoleHistory(
            currentUser.id,
            "http",
            {
              method: payload.method,
              url: payload.url,
              headers: payload.headers ?? {},
              body: canSendBody(payload.method) ? payload.body ?? "" : "",
              timeoutMs
            },
            responsePayload
          );
          trackedRequest.complete({
            status: "success",
            statusCode: upstreamResponse.status,
            executionMs: responsePayload.durationMs,
            persistMs: Date.now() - persistStartedAtMs
          });
        } else {
          trackedRequest.complete({
            status: "success",
            statusCode: upstreamResponse.status,
            executionMs: responsePayload.durationMs,
            persistMs: 0
          });
        }
        response.status(200).json(responsePayload);
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid request payload", issues: error.issues });
        return;
      }

      if (error instanceof DisallowedNetworkTargetError) {
        trackedRequest?.complete({
          status: "blocked",
          errorMessage: error.message,
          executionMs: 0,
          persistMs: 0
        });
        const currentUser = requestContext(request).user;
        if (currentUser) {
          await store.insertApiConsoleHistory(
            currentUser.id,
            request.body?.type === "tcp" ? "tcp" : "http",
            request.body?.type === "tcp"
              ? {
                  host: request.body?.host ?? "",
                  port: request.body?.port ?? "",
                  timeoutMs: request.body?.timeoutMs ?? null
                }
              : {
                  method: request.body?.method ?? "GET",
                  url: request.body?.url ?? "",
                  headers: request.body?.headers ?? {},
                  body: request.body?.body ?? "",
                  timeoutMs: request.body?.timeoutMs ?? 10000
                },
            {
              kind: request.body?.type === "tcp" ? "tcp" : "http",
              status: 403,
              statusText: error.message,
              durationMs: 0,
              ok: false,
              headers: {},
              bodyText: "",
              target: request.body?.url ?? request.body?.host ?? ""
            }
          );
        }
        await writeAuditLog(store, {
          action: "tools.request",
          user: requestContext(request).user,
          target: request.body?.url ?? request.body?.host,
          outcome: "blocked",
          ipAddress: getClientIp(request),
          details: {
            reason: "network_policy"
          }
        });
        response.status(403).json({ message: error.message });
        return;
      }

      if (error instanceof Error) {
        trackedRequest?.complete({
          status: /timed out|timeout/i.test(error.message) ? "timeout" : "failure",
          errorMessage: error.message,
          executionMs: 0,
          persistMs: 0
        });
        const currentUser = requestContext(request).user;
        if (currentUser) {
          await store.insertApiConsoleHistory(
            currentUser.id,
            request.body?.type === "tcp" ? "tcp" : "http",
            request.body?.type === "tcp"
              ? {
                  host: request.body?.host ?? "",
                  port: request.body?.port ?? "",
                  timeoutMs: request.body?.timeoutMs ?? null
                }
              : {
                  method: request.body?.method ?? "GET",
                  url: request.body?.url ?? "",
                  headers: request.body?.headers ?? {},
                  body: request.body?.body ?? "",
                  timeoutMs: request.body?.timeoutMs ?? 10000
                },
            {
              kind: request.body?.type === "tcp" ? "tcp" : "http",
              status: 502,
              statusText: error.message,
              durationMs: 0,
              ok: false,
              headers: {},
              bodyText: "",
              target: request.body?.url ?? request.body?.host ?? ""
            }
          );
        }
        response.status(502).json({ message: error.message });
        return;
      }

      throw error;
    }
  });

  app.post("/api/monitors", async (request, response) => {
    try {
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(MONITOR_CREATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
        )
      ) {
        return;
      }
      const payload = monitorSchema.parse(request.body);
      if (payload.type === "tcp") {
        await assertAllowedResolvedTcpTarget(payload.host, hostResolver);
      } else {
        await assertAllowedResolvedHttpTarget(payload.url, hostResolver);
      }
      const createdMonitor = await store.addMonitor(payload);
      if (createdMonitor.enabled) {
        await scheduler.runNow(createdMonitor);
        if (enableScheduler) {
          scheduler.registerMonitor(createdMonitor, false);
        }
      }
      await writeAuditLog(store, {
        action: "monitor.create",
        user: requestContext(request).user,
        target: createdMonitor.id,
        outcome: "success",
        ipAddress: getClientIp(request),
        details: {
          type: createdMonitor.type
        }
      });
      response.status(201).json(createdMonitor);
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid monitor payload", issues: error.issues });
        return;
      }

      if (error instanceof DuplicateMonitorNameError) {
        response.status(409).json({ message: "Monitor name already exists" });
        return;
      }

      if (error instanceof MonitorLimitExceededError) {
        response.status(409).json({ message: `Monitor limit reached. Maximum ${MAX_MONITORS} monitors.` });
        return;
      }

      if (error instanceof DisallowedNetworkTargetError) {
        response.status(403).json({ message: error.message });
        return;
      }

      throw error;
    }
  });

  app.put("/api/monitors/:id", async (request, response) => {
    try {
      if (
        !enforceRateLimit(
          response,
          rateLimiter.check(MONITOR_UPDATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
        )
      ) {
        return;
      }
      const payload = monitorSchema.parse(request.body);
      if (payload.type === "tcp") {
        await assertAllowedResolvedTcpTarget(payload.host, hostResolver);
      } else {
        await assertAllowedResolvedHttpTarget(payload.url, hostResolver);
      }
      const updatedMonitor = await store.updateMonitor(request.params.id, payload);

      if (!updatedMonitor) {
        response.status(404).json({ message: "Monitor not found" });
        return;
      }

      if (updatedMonitor.enabled) {
        await scheduler.runNow(updatedMonitor);
        if (enableScheduler) {
          scheduler.registerMonitor(updatedMonitor, false);
        }
      } else {
        scheduler.unregisterMonitor(updatedMonitor.id);
      }
      await writeAuditLog(store, {
        action: "monitor.update",
        user: requestContext(request).user,
        target: updatedMonitor.id,
        outcome: "success",
        ipAddress: getClientIp(request),
        details: {
          type: updatedMonitor.type
        }
      });

      response.status(200).json(updatedMonitor);
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ message: "Invalid monitor payload", issues: error.issues });
        return;
      }

      if (error instanceof DuplicateMonitorNameError) {
        response.status(409).json({ message: "Monitor name already exists" });
        return;
      }

      if (error instanceof DisallowedNetworkTargetError) {
        response.status(403).json({ message: error.message });
        return;
      }

      throw error;
    }
  });

  app.post("/api/monitors/:id/disable", async (request, response) => {
    if (
      !enforceRateLimit(
        response,
        rateLimiter.check(MONITOR_UPDATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
      )
    ) {
      return;
    }

    const updatedMonitor = await store.setMonitorEnabled(request.params.id, false);
    if (!updatedMonitor) {
      response.status(404).json({ message: "Monitor not found" });
      return;
    }

    scheduler.unregisterMonitor(updatedMonitor.id);
    await writeAuditLog(store, {
      action: "monitor.disable",
      user: requestContext(request).user,
      target: updatedMonitor.id,
      outcome: "success",
      ipAddress: getClientIp(request),
      details: {
        type: updatedMonitor.type
      }
    });
    response.status(200).json(updatedMonitor);
  });

  app.post("/api/monitors/:id/enable", async (request, response) => {
    if (
      !enforceRateLimit(
        response,
        rateLimiter.check(MONITOR_UPDATE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
      )
    ) {
      return;
    }

    const updatedMonitor = await store.setMonitorEnabled(request.params.id, true);
    if (!updatedMonitor) {
      response.status(404).json({ message: "Monitor not found" });
      return;
    }

    await scheduler.runNow(updatedMonitor);
    if (enableScheduler) {
      scheduler.registerMonitor(updatedMonitor, false);
    }
    await writeAuditLog(store, {
      action: "monitor.enable",
      user: requestContext(request).user,
      target: updatedMonitor.id,
      outcome: "success",
      ipAddress: getClientIp(request),
      details: {
        type: updatedMonitor.type
      }
    });
    response.status(200).json(updatedMonitor);
  });

  app.delete("/api/monitors/:id", async (request, response) => {
    if (
      !enforceRateLimit(
        response,
        rateLimiter.check(MONITOR_DELETE_RATE_LIMIT_RULE, [requestContext(request).user?.id, getClientIp(request)])
      )
    ) {
      return;
    }
    const deleted = await store.deleteMonitor(request.params.id);
    if (!deleted) {
      response.status(404).json({ message: "Monitor not found" });
      return;
    }
    await writeAuditLog(store, {
      action: "monitor.delete",
      user: requestContext(request).user,
      target: request.params.id,
      outcome: "success",
      ipAddress: getClientIp(request)
    });
    scheduler.unregisterMonitor(request.params.id);
    response.status(204).send();
  });

  app.locals.monitorScheduler = scheduler;

  return app;
};

const SESSION_COOKIE_NAME = "apitest_session";
const SESSION_IDLE_TTL_MS = 1000 * 60 * 60 * 2;
const LOGIN_RATE_LIMIT_RULE: RateLimitRule = {
  id: "login",
  windowMs: 60_000,
  max: 5
};
const MONITOR_CREATE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "monitor-create",
  windowMs: 30_000,
  max: 5
};
const MONITOR_UPDATE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "monitor-update",
  windowMs: 30_000,
  max: 10
};
const MONITOR_DELETE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "monitor-delete",
  windowMs: 30_000,
  max: 5
};
const BOARD_CREATE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "board-create",
  windowMs: 30_000,
  max: 5
};
const BOARD_UPDATE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "board-update",
  windowMs: 30_000,
  max: 10
};
const BOARD_DELETE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "board-delete",
  windowMs: 30_000,
  max: 5
};
const BOARD_ITEM_CREATE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "board-item-create",
  windowMs: 10_000,
  max: 10
};
const BOARD_ITEM_DELETE_RATE_LIMIT_RULE: RateLimitRule = {
  id: "board-item-delete",
  windowMs: 10_000,
  max: 10
};
const TOOLS_VIEWER_RATE_LIMIT_RULE: RateLimitRule = {
  id: "tools-viewer",
  windowMs: 5_000,
  max: 1
};
const TOOLS_ADMIN_RATE_LIMIT_RULE: RateLimitRule = {
  id: "tools-admin",
  windowMs: 2_000,
  max: 1
};
const MAX_PROXY_RESPONSE_BODY_BYTES = 1024 * 1024;
type RequestWithContext = express.Request & {
  context?: {
    user?: AuthUser;
  };
};

function createHttpProbeTransport(
  hostResolver: typeof resolveHostAddresses = resolveHostAddresses
): ProbeTransport {
  return async (monitor: MonitorDefinition) => {
    if (monitor.type === "tcp") {
      await assertAllowedResolvedTcpTarget(monitor.host, hostResolver);
      return probeTcpMonitor(monitor.host, monitor.port, monitor.timeoutMs);
    }

    await assertAllowedResolvedHttpTarget(monitor.url, hostResolver);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), monitor.timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await performHttpRequest(monitor.url, {
        method: monitor.method,
        headers: monitor.headers,
        body: canSendBody(monitor.method) ? monitor.body : undefined,
        signal: controller.signal,
        preferCurl: true,
        timeoutMs: monitor.timeoutMs,
        followRedirects: monitor.followRedirects
      });
      const durationMs = Date.now() - startedAt;

      return {
        statusCode: response.status,
        durationMs,
        body: readProbeBody(response)
      };
    } finally {
      clearTimeout(timeoutId);
    }
  };
}

function canSendBody(method: HttpMethod) {
  return method !== "GET";
}

function probeTcpMonitor(host: string, port: number, timeoutMs: number) {
  return new Promise<{ durationMs: number }>((resolve, reject) => {
    const socket = new net.Socket();
    const startedAt = Date.now();

    const cleanup = () => {
      socket.removeAllListeners();
      socket.destroy();
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      const durationMs = Date.now() - startedAt;
      cleanup();
      resolve({ durationMs });
    });
    socket.once("timeout", () => {
      cleanup();
      reject(new Error(`TCP connection timed out after ${timeoutMs}ms`));
    });
    socket.once("error", (error) => {
      cleanup();
      reject(error);
    });

    socket.connect(port, host);
  });
}

function requestContext(request: express.Request) {
  const typedRequest = request as RequestWithContext;
  if (!typedRequest.context) {
    typedRequest.context = {};
  }

  return typedRequest.context;
}

function isPublicRoute(method: string, path: string) {
  return (
    path === "/health" ||
    path === "/health/live" ||
    path === "/health/ready" ||
    (method === "POST" && path === "/api/auth/login")
  );
}

  function requiresAdminRole(method: string, path: string) {
  return (
    (method === "GET" && path === "/api/audit-logs") ||
    (method === "GET" && path === "/api/system/health") ||
    (method === "GET" && path === "/api/system/requests") ||
    (method === "POST" && path === "/api/system/self-check") ||
    (method === "POST" && path === "/api/boards") ||
    (method === "PUT" && path === "/api/boards/order") ||
    (method === "PUT" && /^\/api\/boards\/[^/]+$/.test(path)) ||
    (method === "DELETE" && /^\/api\/boards\/[^/]+$/.test(path)) ||
    (method === "POST" && /^\/api\/boards\/[^/]+\/items$/.test(path)) ||
    (method === "DELETE" && /^\/api\/boards\/[^/]+\/items\/[^/]+$/.test(path)) ||
    (method === "POST" && path === "/api/monitors") ||
    (method === "POST" && /^\/api\/monitors\/[^/]+\/disable$/.test(path)) ||
    (method === "POST" && /^\/api\/monitors\/[^/]+\/enable$/.test(path)) ||
    (method === "PUT" && path.startsWith("/api/monitors/")) ||
    (method === "DELETE" && path.startsWith("/api/monitors/"))
  );
}

function readCookie(cookieHeader: string | undefined, name: string) {
  if (!cookieHeader) {
    return null;
  }

  const target = cookieHeader
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));

  return target ? decodeURIComponent(target.slice(name.length + 1)) : null;
}

function buildSessionCookie(sessionId: string) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(
    SESSION_IDLE_TTL_MS / 1000
  )}`;
}

function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function getClientIp(request: express.Request) {
  const forwarded = request.headers["x-forwarded-for"];
  const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0];
  return forwardedIp?.trim() || request.socket.remoteAddress || "unknown";
}

function getToolsRateLimitRule(role: AuthUser["role"] | undefined) {
  return role === "viewer" ? TOOLS_VIEWER_RATE_LIMIT_RULE : TOOLS_ADMIN_RATE_LIMIT_RULE;
}

function normalizeUsernameForLogin(username: string) {
  return username.trim().toLowerCase();
}

function parsePositiveInt(value: unknown, fallback: number) {
  const firstValue = Array.isArray(value) ? value[0] : value;
  const parsed = Number(firstValue);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function enforceRateLimit(response: express.Response, result: ReturnType<FixedWindowRateLimiter["check"]>) {
  if (result.allowed) {
    return true;
  }

  response.setHeader("Retry-After", String(result.retryAfterSeconds));
  response.status(429).json({
    message: "Too many requests",
    retryAfterSeconds: result.retryAfterSeconds
  });
  return false;
}

function getSessionExpiryDate() {
  return new Date(Date.now() + SESSION_IDLE_TTL_MS).toISOString();
}

function assertResponseBodyWithinLimit(bodyText: string) {
  if (Buffer.byteLength(bodyText, "utf8") > MAX_PROXY_RESPONSE_BODY_BYTES) {
    throw new Error(`Response body exceeded ${MAX_PROXY_RESPONSE_BODY_BYTES} bytes`);
  }
}

function readProbeBody(response: HttpRequestResult) {
  const contentType = response.headers["content-type"] ?? "";

  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(response.bodyText);
    } catch {
      return response.bodyText;
    }
  }

  return response.bodyText;
}

function performNodeHttpRequest(
  targetUrl: string,
  options: {
    method: HttpMethod;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    followRedirects?: boolean;
    redirectCount?: number;
  }
) {
  return new Promise<HttpRequestResult>((resolve, reject) => {
    const url = new URL(targetUrl);
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: options.method,
        headers: options.headers
      },
      async (response) => {
        const statusCode = response.statusCode ?? 0;
        const location = response.headers.location;
        if (
          options.followRedirects &&
          statusCode >= 300 &&
          statusCode < 400 &&
          location &&
          (options.redirectCount ?? 0) < 5
        ) {
          response.resume();
          try {
            const nextUrl = new URL(location, targetUrl).toString();
            resolve(
              await performNodeHttpRequest(nextUrl, {
                ...options,
                redirectCount: (options.redirectCount ?? 0) + 1
              })
            );
          } catch (error) {
            reject(error);
          }
          return;
        }

        const chunks: Buffer[] = [];

        response.on("data", (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            statusText: response.statusMessage ?? "",
            ok: (response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 300,
            headers: Object.fromEntries(
              Object.entries(response.headers)
                .filter((entry): entry is [string, string | string[]] => entry[1] !== undefined)
                .map(([key, value]) => [key, Array.isArray(value) ? value.join(", ") : String(value)])
            ),
            bodyText: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );

    const handleAbort = () => {
      request.destroy(new Error("Request timed out"));
    };

    options.signal?.addEventListener("abort", handleAbort, { once: true });
    request.on("error", (error) => {
      options.signal?.removeEventListener("abort", handleAbort);
      reject(error);
    });

    request.on("close", () => {
      options.signal?.removeEventListener("abort", handleAbort);
    });

    if (options.body) {
      request.write(options.body);
    }

    request.end();
  });
}

async function performCurlHttpRequest(
  targetUrl: string,
  options: {
    method: HttpMethod;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
    followRedirects?: boolean;
  }
) {
  const timeoutMs = options.timeoutMs ?? extractAbortTimeout(options.signal) ?? 10_000;
  const timeoutSeconds = formatCurlTimeoutSeconds(timeoutMs);
  const tempDir = mkdtempSync(join(tmpdir(), "apitest-curl-"));
  const headersFile = join(tempDir, "headers.txt");
  const bodyFile = join(tempDir, "body.txt");
  const args: string[] = [
    "-sS",
    "-X",
    options.method,
    "--max-time",
    timeoutSeconds,
    "--connect-timeout",
    timeoutSeconds,
    "--dump-header",
    headersFile,
    "--output",
    bodyFile,
    "--write-out",
    "%{http_code}",
    targetUrl
  ];

  if (options.followRedirects) {
    args.unshift("-L");
  }

  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      args.push("-H", `${key}: ${value}`);
    }
  }

  if (options.body) {
    args.push("--data-raw", options.body);
  }

  try {
    const { stdout } = await execFileAsync("curl", args, {
      encoding: "utf8",
      timeout: timeoutMs
    });
    const bodyText = readFileSync(bodyFile, "utf8");
    const rawHeaders = readFileSync(headersFile, "utf8");
    const status = Number.parseInt(stdout.trim(), 10) || 0;

    return {
      status,
      statusText: parseStatusText(rawHeaders),
      ok: status >= 200 && status < 300,
      headers: parseCurlHeaders(rawHeaders),
      bodyText
    };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function formatCurlTimeoutSeconds(timeoutMs: number) {
  return (Math.max(timeoutMs, 100) / 1000)
    .toFixed(3)
    .replace(/0+$/, "")
    .replace(/\.$/, "");
}

function extractAbortTimeout(signal: AbortSignal | undefined) {
  const timeoutReason = signal?.reason;
  if (timeoutReason instanceof Error && /timed out/i.test(timeoutReason.message)) {
    return 10_000;
  }

  return undefined;
}

function shouldFallbackToCurl(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = `${error.message} ${(error as { cause?: { message?: string } }).cause?.message ?? ""}`.toUpperCase();
  return message.includes("ENETUNREACH") || message.includes("ECONNRESET") || message.includes("EHOSTUNREACH");
}

function parseStatusText(rawHeaders: string) {
  const statusLines = rawHeaders
    .split(/\r?\n/)
    .filter((line) => line.startsWith("HTTP/"))
    .map((line) => line.replace(/^HTTP\/\d+(?:\.\d+)?\s+\d+\s*/, "").trim())
    .filter(Boolean);

  return statusLines.at(-1) ?? "";
}

function parseCurlHeaders(rawHeaders: string) {
  const headerBlocks = rawHeaders
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  const finalHeaderBlock = headerBlocks.at(-1) ?? "";
  const headerLines = finalHeaderBlock.split(/\r?\n/).slice(1);

  return Object.fromEntries(
    headerLines
      .map((line) => {
        const separatorIndex = line.indexOf(":");
        if (separatorIndex <= 0) {
          return null;
        }

        return [line.slice(0, separatorIndex).trim().toLowerCase(), line.slice(separatorIndex + 1).trim()] as const;
      })
      .filter((entry): entry is [string, string] => entry !== null)
  );
}

async function performHttpRequest(
  targetUrl: string,
  options: {
    method: HttpMethod;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    preferCurl?: boolean;
    timeoutMs?: number;
    followRedirects?: boolean;
  }
) {
  const mockedFetch = globalThis.fetch as
    | ((
        input: string,
        init?: {
          method?: string;
          headers?: Record<string, string>;
          body?: string;
          signal?: AbortSignal;
          redirect?: "manual" | "follow";
        }
      ) => Promise<Response>)
    | undefined;

  if (typeof mockedFetch === "function" && "mock" in mockedFetch) {
    return mockedFetch(targetUrl, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      signal: options.signal,
      redirect: options.followRedirects ? "follow" : "manual"
    }).then(async (response) => ({
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      headers: Object.fromEntries(response.headers.entries()),
      bodyText: await response.text()
    }));
  }

  if (options.preferCurl) {
    try {
      return await performCurlHttpRequest(targetUrl, options);
    } catch (error) {
      return performNodeHttpRequest(targetUrl, options);
    }
  }

  try {
    return await performNodeHttpRequest(targetUrl, options);
  } catch (error) {
    if (!shouldFallbackToCurl(error)) {
      throw error;
    }

    return performCurlHttpRequest(targetUrl, options);
  }
}

async function writeAuditLog(
  store: MonitorStore,
  input: {
    action: string;
    user?: AuthUser;
    username?: string;
    target?: string;
    outcome: "success" | "failure" | "blocked";
    ipAddress?: string;
    details?: Record<string, unknown>;
  }
) {
  await store.insertAuditLog({
    userId: input.user?.id,
    username: input.user?.username ?? input.username,
    action: input.action,
    target: input.target,
    outcome: input.outcome,
    ipAddress: input.ipAddress,
    details: input.details,
    createdAt: new Date().toISOString()
  });
}

async function getDatabaseStatus(store: MonitorStore): Promise<SystemCheckStatus> {
  try {
    await store.ping();
    return "healthy";
  } catch {
    return "failure";
  }
}

async function runSystemSelfCheck(store: MonitorStore, scheduler: ProbeScheduler) {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const checks: SystemSelfCheckItem[] = [];

  const apiStartedAtMs = Date.now();
  checks.push({
    key: "api",
    label: "API",
    status: "healthy",
    latencyMs: Date.now() - apiStartedAtMs,
    details: "API process is responding"
  });

  const databaseStartedAtMs = Date.now();
  let databaseStatus: SystemCheckStatus = "healthy";
  let databaseDetails = "Database round-trip succeeded";
  try {
    await store.ping();
  } catch (error) {
    databaseStatus = "failure";
    databaseDetails = error instanceof Error ? error.message : "Database probe failed";
  }
  checks.push({
    key: "database",
    label: "Database",
    status: databaseStatus,
    latencyMs: Date.now() - databaseStartedAtMs,
    details: databaseDetails
  });

  const schedulerStartedAtMs = Date.now();
  const schedulerSnapshot = await scheduler.getSystemSnapshot();
  const schedulerStatus: SystemCheckStatus =
    schedulerSnapshot.status !== "running"
      ? "failure"
      : schedulerSnapshot.overdueCount > 0 || Boolean(schedulerSnapshot.lastTickError)
        ? "warning"
        : "healthy";
  checks.push({
    key: "scheduler",
    label: "Scheduler",
    status: schedulerStatus,
    latencyMs: Date.now() - schedulerStartedAtMs,
    details:
      schedulerSnapshot.lastTickError ??
      `queued=${schedulerSnapshot.queuedCount}, inFlight=${schedulerSnapshot.inFlightCount}, overdue=${schedulerSnapshot.overdueCount}`
  });

  const overallStatus: SystemCheckStatus = checks.some((check) => check.status === "failure")
    ? "failure"
    : checks.some((check) => check.status === "warning")
      ? "warning"
      : "healthy";

  return {
    status: overallStatus,
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAtMs,
    checks
  };
}
