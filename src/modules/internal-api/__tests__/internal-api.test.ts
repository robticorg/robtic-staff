import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import mongoose, { Types } from "mongoose";
import { config } from "../../../config/index.ts";
import { StaffModel } from "../../staff/models/staff.model.ts";
import { StaffPointTransactionModel } from "../../staff/models/staff-point-transaction.model.ts";
import { StaffPointTransactionType } from "../../staff/types/enums.ts";
import { FailedAuthLimiter } from "../auth.ts";
import { connectorKeysFromEnv, NonceStore, signConnector } from "../connector.ts";
import { handlePointsRequest, type PointsDeps } from "../points.handler.ts";
import { parsePointsRequest } from "../points-request.ts";
import { routeInternalRequest } from "../server.ts";

const GUILD = "123456789012345678";
const USER = "223456789012345678";
export const SYSTEM_SECRET = "s".repeat(43);
const OLD_SECRET = "o".repeat(43);
const TICKET_SECRET = "t".repeat(43);
const KEYS = new Map([["system", [SYSTEM_SECRET, OLD_SECRET]], ["ticket", [TICKET_SECRET]]]);

describe("points request validation", () => {
  it("fills safe defaults for type and reason", () => {
    expect(parsePointsRequest({ guildId: GUILD, userId: USER, amount: 1 })).toEqual({
      ok: true,
      value: {
        guildId: GUILD,
        userId: USER,
        amount: 1,
        type: StaffPointTransactionType.OTHER,
        reason: "Internal API",
        idempotencyKey: null,
      },
    });
  });

  it("rejects bad ids, amounts, types and keys", () => {
    const base = { guildId: GUILD, userId: USER, amount: 1 };
    expect(parsePointsRequest(null).ok).toBe(false);
    expect(parsePointsRequest({ ...base, guildId: "abc" }).ok).toBe(false);
    expect(parsePointsRequest({ ...base, userId: undefined }).ok).toBe(false);
    for (const amount of [0, 1.5, "1.5", "abc", "0", 5000, "5000"]) {
      expect(parsePointsRequest({ ...base, amount }).ok).toBe(false);
    }
    expect(parsePointsRequest({ ...base, type: "FREE_MONEY" }).ok).toBe(false);
    expect(parsePointsRequest({ ...base, idempotencyKey: "" }).ok).toBe(false);
    expect(parsePointsRequest({ ...base, amount: -3 }).ok).toBe(true);
  });

  it('maps type "ticket" to Ticket Points and "msg" to Message Points, any case', () => {
    const typeOf = (type: unknown) => {
      const parsed = parsePointsRequest({ guildId: GUILD, userId: USER, amount: 1, type });
      return parsed.ok ? parsed.value.type : null;
    };
    expect(typeOf("ticket")).toBe(StaffPointTransactionType.TICKET_CLAIM);
    expect(typeOf("Ticket")).toBe(StaffPointTransactionType.TICKET_CLAIM);
    expect(typeOf("msg")).toBe(StaffPointTransactionType.MESSAGE);
    expect(typeOf(" MSG ")).toBe(StaffPointTransactionType.MESSAGE);
    expect(typeOf("warning")).toBe(StaffPointTransactionType.USER_WARNING);
    expect(typeOf("Warn")).toBe(StaffPointTransactionType.USER_WARNING);
    // Full names still work; no type still means OTHER.
    expect(typeOf("TICKET_CLAIM")).toBe(StaffPointTransactionType.TICKET_CLAIM);
    expect(typeOf("USER_WARNING")).toBe(StaffPointTransactionType.USER_WARNING);
    expect(typeOf("pub")).toBe(StaffPointTransactionType.SPECIAL_POST);
    expect(typeOf("sub")).toBe(StaffPointTransactionType.PRIVATE_CHANNEL_CREATE);
    expect(typeOf("SUB-DELETE")).toBe(StaffPointTransactionType.PRIVATE_CHANNEL_DELETE);
    expect(typeOf("role")).toBe(StaffPointTransactionType.SELLER_ROLE);
    expect(typeOf(undefined)).toBe(StaffPointTransactionType.OTHER);
    expect(typeOf("message points")).toBeNull();
  });

  it("names the allowed types when the type is wrong", () => {
    const parsed = parsePointsRequest({ guildId: GUILD, userId: USER, amount: 1, type: "bananas" });
    expect(!parsed.ok && parsed.error).toContain("ticket, msg");
  });

  it("accepts the amount as a numeric string", () => {
    const parsed = parsePointsRequest({ guildId: GUILD, userId: USER, amount: "5" });
    expect(parsed.ok && parsed.value.amount).toBe(5);
    const negative = parsePointsRequest({ guildId: GUILD, userId: USER, amount: " -2 " });
    expect(negative.ok && negative.value.amount).toBe(-2);
  });

  it("explains that ids must be strings when they arrive as numbers", () => {
    const parsed = parsePointsRequest({ guildId: 123456789012345678, userId: USER, amount: 1 });
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.error).toContain("string");
  });
});

describe("points API connector keys", () => {
  const url = "http://robtic-staff:8788/internal/staff/points";
  const send = (headers: Record<string, string>, body: string, ip = "10.0.0.2", limiter = new FailedAuthLimiter(10, 60_000), nonces = new NonceStore()) =>
    routeInternalRequest(new Request(url, { method: "POST", headers, body }), KEYS, ip, limiter, nonces);

  it("reads keys from the env: both of a rotation, and never a short one", () => {
    const keys = connectorKeysFromEnv({ CONNECTOR_SYSTEM_SECRET: SYSTEM_SECRET, CONNECTOR_SYSTEM_SECRET_OLD: OLD_SECRET, CONNECTOR_TICKET_SECRET: "short" });
    expect(keys.get("system")).toEqual([SYSTEM_SECRET, OLD_SECRET]);
    expect(keys.has("ticket")).toBe(false);
  });

  it("accepts a signed request, and the old key during a rotation", async () => {
    const body = "{}";
    expect((await send(signConnector("system", SYSTEM_SECRET, "POST", url, body), body)).status).toBe(400); // past auth → validation
    expect((await send(signConnector("system", OLD_SECRET, "POST", url, body), body)).status).toBe(400);
  });

  it("refuses unsigned, wrongly signed, changed, stale and replayed requests", async () => {
    const body = JSON.stringify({ userId: USER });
    expect((await send({}, body)).status).toBe(401);
    expect((await send({ authorization: "Bearer anything" }, body)).status).toBe(401);
    expect((await send(signConnector("system", "x".repeat(43), "POST", url, body), body)).status).toBe(401);
    // Signed for one body, sent with another.
    expect((await send(signConnector("system", SYSTEM_SECRET, "POST", url, "{}"), body)).status).toBe(401);
    // Two minutes old.
    expect((await send(signConnector("system", SYSTEM_SECRET, "POST", url, body, Date.now() - 120_000), body)).status).toBe(401);
    // The same signed request twice: the second is a replay.
    const nonces = new NonceStore();
    const headers = signConnector("system", SYSTEM_SECRET, "POST", url, body);
    expect((await send(headers, body, "10.0.0.2", undefined, nonces)).status).toBe(400);
    expect((await send(headers, body, "10.0.0.2", undefined, nonces)).status).toBe(401);
    // A caller nobody made a key for.
    expect((await send(signConnector("guard", SYSTEM_SECRET, "POST", url, body), body)).status).toBe(401);
  });

  it("lets each bot use only its own endpoints", async () => {
    const check = "http://robtic-staff:8788/internal/staff/check?guildId=1&userId=2";
    const asTicket = await routeInternalRequest(new Request(check, { headers: signConnector("ticket", TICKET_SECRET, "GET", check) }), KEYS);
    expect(asTicket.status).toBe(403);
    const asSystem = await routeInternalRequest(new Request(check, { headers: signConnector("system", SYSTEM_SECRET, "GET", check) }), KEYS);
    expect(asSystem.status).toBe(400); // allowed; the ids are just bad
  });

  it("refuses requests through the public proxy and works not at all without keys", async () => {
    const body = "{}";
    const proxied = { ...signConnector("system", SYSTEM_SECRET, "POST", url, body), "x-forwarded-for": "1.2.3.4" };
    expect((await send(proxied, body)).status).toBe(403);
    const none = await routeInternalRequest(new Request(url, { method: "POST", headers: signConnector("system", SYSTEM_SECRET, "POST", url, body), body }), new Map());
    expect(none.status).toBe(503);
  });

  it("answers 404 / 405 before any auth, and keeps secrets out of answers", async () => {
    expect((await routeInternalRequest(new Request(url), KEYS)).status).toBe(405);
    expect((await routeInternalRequest(new Request("http://robtic-staff:8788/other"), KEYS)).status).toBe(404);
    const body = "not json";
    const bad = await send(signConnector("system", SYSTEM_SECRET, "POST", url, body), body);
    expect(bad.status).toBe(400);
    expect(JSON.stringify(await bad.json())).not.toContain(SYSTEM_SECRET);
  });

  it("blocks an address after too many bad signatures, even a good one", async () => {
    const limiter = new FailedAuthLimiter(3, 60_000);
    for (let i = 0; i < 3; i += 1) expect((await send({}, "x", "1.2.3.4", limiter)).status).toBe(401);
    expect((await send(signConnector("system", SYSTEM_SECRET, "POST", url, "{}"), "{}", "1.2.3.4", limiter)).status).toBe(429);
    expect((await send(signConnector("system", SYSTEM_SECRET, "POST", url, "{}"), "{}", "5.6.7.8", limiter)).status).toBe(400);
  });

  it("answers the health check without saying anything about keys, and tolerates a trailing slash", async () => {
    const health = await routeInternalRequest(new Request("http://robtic-staff:8788/internal/health"), new Map());
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ success: true, service: "staff-points" });
    const slashUrl = `${url}/`;
    const slash = await routeInternalRequest(new Request(slashUrl, { method: "POST", headers: signConnector("system", SYSTEM_SECRET, "POST", slashUrl, "{}"), body: "{}" }), KEYS);
    expect(slash.status).toBe(400); // reached validation, not 404
  });

  it("lets a blocked address back in once the window passes", () => {
    const limiter = new FailedAuthLimiter(1, 1_000);
    limiter.recordFailure("9.9.9.9", 0);
    expect(limiter.isBlocked("9.9.9.9", 500)).toBe(true);
    expect(limiter.isBlocked("9.9.9.9", 1_000)).toBe(false);
  });
});

describe("points handler", () => {
  const staffId = new Types.ObjectId();
  const calls: unknown[] = [];
  const breakCalls: unknown[] = [];
  const deps: PointsDeps = {
    findStaff: async (_guildId, userId) => (userId === USER ? { _id: staffId } : null),
    addPoints: async (input) => {
      calls.push(input);
      return { balance: 5, duplicate: false };
    },
    addBreakPoints: async (input) => {
      breakCalls.push(input);
      return { breakPoints: 3, duplicate: false };
    },
  };

  it("adds through the point transaction service with an idempotency reference", async () => {
    const response = await handlePointsRequest(
      { guildId: GUILD, userId: USER, amount: 2, idempotencyKey: "bot-a:42" },
      deps,
    );
    expect(response).toEqual({
      status: 200,
      body: { success: true, ignored: false, onBreak: false, duplicate: false, balance: 5 },
    });
    expect(calls.at(-1)).toMatchObject({
      staffId,
      amount: 2,
      type: StaffPointTransactionType.OTHER,
      referenceId: "api:bot-a:42",
    });
  });

  it("ignores users who aren't staff (or no longer are) without adding points", async () => {
    const ignored = { status: 200, body: { success: true, ignored: true, reason: "not staff" } };
    const before = calls.length;

    const notStaff = await handlePointsRequest({ guildId: GUILD, userId: "323456789012345678", amount: 1 }, deps);
    expect(notStaff).toEqual(ignored);

    for (const status of ["FIRED", "BLACKLISTED", "TRANSFERRED"]) {
      const res = await handlePointsRequest(
        { guildId: GUILD, userId: USER, amount: 1 },
        { ...deps, findStaff: async () => ({ _id: staffId, status }) },
      );
      expect(res).toEqual(ignored);
    }
    expect(calls.length).toBe(before);
  });

  it("records staff on break as break points, never as real points", async () => {
    const before = calls.length;
    const onBreak = await handlePointsRequest(
      { guildId: GUILD, userId: USER, amount: 1, idempotencyKey: "k1" },
      { ...deps, findStaff: async () => ({ _id: staffId, status: "BREAK" }) },
    );
    expect(onBreak).toEqual({
      status: 200,
      body: { success: true, ignored: false, onBreak: true, duplicate: false, breakPoints: 3 },
    });
    expect(calls.length).toBe(before);
    expect(breakCalls.at(-1)).toMatchObject({
      staffId,
      guildId: GUILD,
      amount: 1,
      referenceId: "api:k1",
    });
  });

  it("answers 500 without details on failure", async () => {
    const failing = await handlePointsRequest(
      { guildId: GUILD, userId: USER, amount: 1 },
      { ...deps, addPoints: async () => { throw new Error("db exploded at host x"); } },
    );
    expect(failing).toEqual({ status: 500, body: { success: false, error: "internal error" } });
  });
});

let hasDb = false;
try {
  await mongoose.connect(config.mongoUri, {
    dbName: `${config.mongoDbName}_test`,
    serverSelectionTimeoutMS: 1500,
  });
  hasDb = true;
} catch {
  hasDb = false;
}

describe.skipIf(!hasDb)("points API with the real transaction store (MongoDB)", () => {
  const API_GUILD = "423456789012345678";
  const API_USER = "523456789012345678";

  beforeAll(async () => {
    await StaffPointTransactionModel.syncIndexes();
    await StaffModel.deleteMany({ guildId: API_GUILD });
    await StaffModel.create({ guildId: API_GUILD, userId: API_USER });
  });

  afterAll(async () => {
    const staff = await StaffModel.findOne({ guildId: API_GUILD, userId: API_USER }).exec();
    if (staff) await StaffPointTransactionModel.deleteMany({ staffId: staff._id });
    await StaffModel.deleteMany({ guildId: API_GUILD });
  });

  it("writes one transaction per idempotency key and keeps the total in step", async () => {
    const body = { guildId: API_GUILD, userId: API_USER, amount: 3, reason: "itest", idempotencyKey: "retry-1" };
    const first = await handlePointsRequest(body);
    const retry = await handlePointsRequest(body);

    expect(first.status).toBe(200);
    expect(first.body.duplicate).toBe(false);
    expect(retry.status).toBe(200);
    expect(retry.body.duplicate).toBe(true);

    const staff = await StaffModel.findOne({ guildId: API_GUILD, userId: API_USER }).exec();
    expect(staff!.points).toBe(3);
    expect(await StaffPointTransactionModel.countDocuments({ staffId: staff!._id })).toBe(1);
  });
});
