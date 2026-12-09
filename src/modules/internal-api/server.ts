import { internalApiConfig } from "../../config/index.ts";
import { internalApiLimits } from "../../data/internal-api/config.ts";
import { logger } from "../../shared/utils/logger.ts";
import { FailedAuthLimiter } from "./auth.ts";
import {
  CONNECTOR_SCOPES, cameThroughProxy, connectorKeysFromEnv, NonceStore, verifyConnector, type ConnectorKeys, type ConnectorRoute,
} from "./connector.ts";
import { handlePointsRequest, type ApiResponse } from "./points.handler.ts";
import { handleStaffCheck, type StaffCheckInput } from "./staff-check.handler.ts";
import { handleRoleCheck, type RoleCheckInput } from "./role-check.handler.ts";

const log = logger.child("internal-api");
const POINTS_PATH = "/internal/staff/points";
const HEALTH_PATH = "/internal/health";
const STAFF_CHECK_PATH = "/internal/staff/check";
const ROLE_CHECK_PATH = "/internal/staff/role";
const failedAuth = new FailedAuthLimiter(
  internalApiLimits.maxFailedAuth,
  internalApiLimits.failedAuthWindowMs,
);
const seenNonces = new NonceStore();

function json(response: ApiResponse): Response {
  return Response.json(response.body, { status: response.status });
}

export async function routeInternalRequest(
  request: Request,
  keys: ConnectorKeys,
  clientIp: string | null = null,
  limiter: FailedAuthLimiter = failedAuth,
  nonces: NonceStore = seenNonces,
): Promise<Response> {
  // "/internal/staff/points/" is the same endpoint — callers often add the slash.
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";

  // Reachability check: `curl http://robtic-staff:8788/internal/health`. Says nothing about keys.
  if (pathname === HEALTH_PATH) {
    return json({ status: 200, body: { success: true, service: "staff-points" } });
  }

  const lookup = pathname === STAFF_CHECK_PATH ? "staff" : pathname === ROLE_CHECK_PATH ? "role" : null;
  if (!lookup && pathname !== POINTS_PATH) return json({ status: 404, body: { success: false, error: "not found" } });
  if (request.method !== "POST" && !(lookup && request.method === "GET")) {
    return json({ status: 405, body: { success: false, error: "method not allowed" } });
  }
  // Only Robtic's own bots, over their own network: never through the public proxy, never without keys.
  if (cameThroughProxy(request)) return json({ status: 403, body: { success: false, error: "internal only" } });
  if (keys.size === 0) return json({ status: 503, body: { success: false, error: "no connector keys are set" } });
  if (clientIp && limiter.isBlocked(clientIp)) {
    return json({ status: 429, body: { success: false, error: "too many failed attempts" } });
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > internalApiLimits.maxBodyBytes) {
    return json({ status: 400, body: { success: false, error: "body too large" } });
  }
  const text = request.method === "GET" ? "" : await request.text();
  if (text.length > internalApiLimits.maxBodyBytes) {
    return json({ status: 400, body: { success: false, error: "body too large" } });
  }

  const check = verifyConnector(request, text, keys, nonces);
  if (!check.ok) {
    if (clientIp) limiter.recordFailure(clientIp);
    log.warn(`internal API: refused a request from ${clientIp ?? "?"} (${check.reason})`);
    return json({ status: 401, body: { success: false, error: "unauthorized" } });
  }
  const route: ConnectorRoute = lookup ?? "points";
  if (!CONNECTOR_SCOPES[check.caller]?.includes(route)) {
    log.warn(`internal API: ${check.caller} may not use ${route}`);
    return json({ status: 403, body: { success: false, error: `${check.caller} can't use this endpoint` } });
  }
  const caller = check.caller;

  // Staff check: GET ?guildId=…&userId=… or &userIds=a,b,c (a POST with a JSON body also works).
  if (lookup && request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const listOf = (name: string) =>
      params.has(name)
        ? params.getAll(name).flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean)
        : undefined;
    if (lookup === "role") {
      return json(
        await logRoleCheck(caller, {
          guildId: params.get("guildId"),
          roleId: params.get("roleId"),
          roleIds: listOf("roleIds"),
        }),
      );
    }
    return json(
      await logStaffCheck(caller, {
        guildId: params.get("guildId"),
        userId: params.get("userId"),
        userIds: listOf("userIds"),
      }),
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    log.info(`points request from ${caller} → 400 invalid JSON`);
    return json({ status: 400, body: { success: false, error: "invalid JSON" } });
  }

  if (lookup === "staff") return json(await logStaffCheck(caller, (body ?? {}) as StaffCheckInput));
  if (lookup === "role") return json(await logRoleCheck(caller, (body ?? {}) as RoleCheckInput));

  const result = await handlePointsRequest(body);
  // One line per request so `docker logs` shows exactly what callers are getting.
  const b = result.body as Record<string, unknown> & { userId?: string };
  const who = (body as { userId?: unknown })?.userId;
  log.info(
    `points request from ${caller} user=${String(who)} → ${result.status} ` +
      (b.error ? `error="${String(b.error)}"` : b.ignored ? "ignored (not staff)" : b.onBreak ? "break points" : "added"),
  );
  return json(result);
}

async function logStaffCheck(caller: string, input: StaffCheckInput): Promise<ApiResponse> {
  const result = await handleStaffCheck(input);
  const b = result.body as { error?: string; isStaff?: boolean; type?: string | null; count?: number; staffCount?: number };
  const outcome = b.error
    ? `error="${b.error}"`
    : b.count !== undefined
      ? `${b.staffCount}/${b.count} staff`
      : b.isStaff
        ? `staff (${b.type})`
        : "not staff";
  const who = Array.isArray(input.userIds) ? `users=${input.userIds.length}` : `user=${String(input.userId)}`;
  log.info(`staff check from ${caller} ${who} → ${result.status} ${outcome}`);
  return result;
}

async function logRoleCheck(caller: string, input: RoleCheckInput): Promise<ApiResponse> {
  const result = await handleRoleCheck(input);
  const b = result.body as { error?: string; isStaffRole?: boolean; order?: number | null; count?: number; staffRoleCount?: number };
  const outcome = b.error
    ? `error="${b.error}"`
    : b.count !== undefined
      ? `${b.staffRoleCount}/${b.count} staff roles`
      : b.isStaffRole
        ? `staff role (order ${b.order})`
        : "not a staff role";
  const which = Array.isArray(input.roleIds) ? `roles=${input.roleIds.length}` : `role=${String(input.roleId)}`;
  log.info(`role check from ${caller} ${which} → ${result.status} ${outcome}`);
  return result;
}

class InternalApiServer {
  private server: ReturnType<typeof Bun.serve> | null = null;

  start(): void {
    if (this.server) return;
    const { host, port } = internalApiConfig;
    const keys = connectorKeysFromEnv();
    if (keys.size === 0) {
      log.error("No connector keys are set (CONNECTOR_SYSTEM_SECRET, CONNECTOR_TICKET_SECRET): the internal API refuses every request. Make them in the admin console → Vault → Connectors.");
    } else {
      log.info(`internal API accepts connector keys for: ${[...keys.keys()].join(", ")}`);
    }
    try {
      this.server = Bun.serve({
        hostname: host,
        port,
        fetch: (request, server) =>
          routeInternalRequest(request, keys, server.requestIP(request)?.address ?? null).catch((err) => {
            log.error("internal API request crashed", err);
            return json({ status: 500, body: { success: false, error: "internal error" } });
          }),
      });
    } catch (err) {
      // Most often the port is taken. The bot keeps running; only the API is off.
      log.error(
        `internal points API could NOT start on ${host}:${port} — is the port already in use? ` +
          `Set INTERNAL_API_PORT to a free port.`,
        err,
      );
      return;
    }
    log.info(`internal points API listening on ${host}:${port}`);
  }

  stop(): void {
    this.server?.stop();
    this.server = null;
  }
}

export const internalApiServer = new InternalApiServer();
