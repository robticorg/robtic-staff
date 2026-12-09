import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Connector keys: how Robtic's own bots call this bot's internal API (System → Staff, Ticket → Staff). Each connection
// has its own secret, made in the admin console's Vault (Vault → Connectors). The secret is never sent: every request
// carries an HMAC-SHA256 signature over the caller, a timestamp, a one-time nonce, the method, the path with its
// query and a hash of the body. So a request can't be replayed (60 s window, nonce remembered), changed in flight, or
// sent by a bot for something it isn't allowed to do (CONNECTOR_SCOPES).
//
// Env (from the Vault): CONNECTOR_<CALLER>_SECRET, and CONNECTOR_<CALLER>_SECRET_OLD while a key is being rotated.
// The calling bot signs with the same secret (its Vault value points here: ${vault:robtic-staff/CONNECTOR_…}).

export const CONNECTOR_HEADERS = {
  caller: "x-robtic-connector",
  timestamp: "x-robtic-timestamp",
  nonce: "x-robtic-nonce",
  signature: "x-robtic-signature",
} as const;

/** How far a request's timestamp may be from our clock, either way. */
export const CONNECTOR_WINDOW_MS = 60_000;
/** Shorter secrets are ignored: the Vault makes 43-character ones (32 random bytes). */
export const CONNECTOR_MIN_SECRET = 32;

export type ConnectorRoute = "points" | "staff" | "role";
/** Which official bot may call what. Ticket only gives points for claims; System gives points and reads staff info. */
export const CONNECTOR_SCOPES: Record<string, readonly ConnectorRoute[]> = {
  system: ["points", "staff", "role"],
  ticket: ["points"],
};

export type ConnectorKeys = ReadonlyMap<string, readonly string[]>;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function signingString(caller: string, timestamp: string, nonce: string, method: string, pathAndQuery: string, body: string): string {
  return ["v1", caller, timestamp, nonce, method.toUpperCase(), pathAndQuery, sha256(body)].join("\n");
}

const hmac = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest("hex");

/** The headers a calling bot adds (used by tests here; System and Ticket have the same few lines). */
export function signConnector(caller: string, secret: string, method: string, url: string, body = "", now = Date.now()): Record<string, string> {
  const u = new URL(url);
  const timestamp = String(now);
  const nonce = randomBytes(16).toString("hex");
  return {
    [CONNECTOR_HEADERS.caller]: caller,
    [CONNECTOR_HEADERS.timestamp]: timestamp,
    [CONNECTOR_HEADERS.nonce]: nonce,
    [CONNECTOR_HEADERS.signature]: `v1=${hmac(secret, signingString(caller, timestamp, nonce, method, u.pathname + u.search, body))}`,
  };
}

/** The keys this bot accepts, read from the environment. */
export function connectorKeysFromEnv(env: Record<string, string | undefined> = process.env): ConnectorKeys {
  const keys = new Map<string, string[]>();
  for (const caller of Object.keys(CONNECTOR_SCOPES)) {
    const name = `CONNECTOR_${caller.toUpperCase()}_SECRET`;
    const list = [env[name], env[`${name}_OLD`]].map((v) => v?.trim() ?? "").filter((v) => v.length >= CONNECTOR_MIN_SECRET);
    if (list.length) keys.set(caller, list);
  }
  return keys;
}

/** Nonces seen inside the window, so the same signed request is accepted once. */
export class NonceStore {
  private readonly seen = new Map<string, number>();
  constructor(private readonly max = 100_000) {}

  /** True the first time a nonce shows up (and remembers it), false after. */
  claim(nonce: string, now = Date.now()): boolean {
    if (this.seen.size >= this.max) {
      for (const [n, at] of this.seen) if (at <= now - 2 * CONNECTOR_WINDOW_MS) this.seen.delete(n);
      if (this.seen.size >= this.max) return false; // still full: refuse rather than forget
    }
    if (this.seen.has(nonce)) return false;
    this.seen.set(nonce, now);
    return true;
  }
}

export type ConnectorCheck = { ok: true; caller: string } | { ok: false; reason: string };

/** Checks one request's signature. `body` is the raw body text ("" for a GET). */
export function verifyConnector(request: Request, body: string, keys: ConnectorKeys, nonces: NonceStore, now = Date.now()): ConnectorCheck {
  const h = (name: string) => request.headers.get(name)?.trim() ?? "";
  const caller = h(CONNECTOR_HEADERS.caller).toLowerCase();
  const timestamp = h(CONNECTOR_HEADERS.timestamp);
  const nonce = h(CONNECTOR_HEADERS.nonce);
  const signature = /^v1=([0-9a-f]{64})$/.exec(h(CONNECTOR_HEADERS.signature))?.[1];
  if (!caller || !timestamp || !nonce || !signature) return { ok: false, reason: "not signed" };
  const secrets = keys.get(caller);
  if (!secrets) return { ok: false, reason: `unknown caller "${caller}"` };
  const at = Number(timestamp);
  if (!/^\d{13}$/.test(timestamp) || Math.abs(now - at) > CONNECTOR_WINDOW_MS) return { ok: false, reason: "timestamp outside the window" };
  if (!/^[0-9a-f]{32}$/.test(nonce)) return { ok: false, reason: "bad nonce" };
  const url = new URL(request.url);
  const text = signingString(caller, timestamp, nonce, request.method, url.pathname + url.search, body);
  const given = Buffer.from(signature, "hex");
  const match = secrets.some((secret) => timingSafeEqual(Buffer.from(hmac(secret, text), "hex"), given));
  if (!match) return { ok: false, reason: "bad signature" };
  // Only a correctly signed request uses up its nonce, so junk can't fill the store with real-looking ones.
  if (!nonces.claim(`${caller}:${nonce}`, now)) return { ok: false, reason: "replayed request" };
  return { ok: true, caller };
}

/** Requests that came through Robtic's public proxy carry these; the internal API is for the bots' own network. */
export function cameThroughProxy(request: Request): boolean {
  return ["cf-connecting-ip", "x-forwarded-for", "x-real-ip", "forwarded"].some((h) => request.headers.has(h));
}
