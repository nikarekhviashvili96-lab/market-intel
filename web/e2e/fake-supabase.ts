// A stand-in for Supabase during the browser checks (PLAN-0001 T8): it answers the few auth and data-API calls the site
// makes, with the T1 FRED recording as data, so the checks run the same on every machine and in CI with no project,
// no key and no network. Only what the site calls is answered; anything else is a 404 the tests would notice.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { parseFredAnswer } from "../lib/observations";
import { DGS10 } from "../lib/registry";

export const FAKE_PORT = 54399;
export const FAKE_URL = `http://127.0.0.1:${FAKE_PORT}`;
export const TEST_EMAIL = "owner@example.test";
export const TEST_PASSWORD = "e2e-password-long";

const USER = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: TEST_EMAIL,
  email_confirmed_at: "2026-11-28T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  created_at: "2026-11-28T00:00:00Z",
};

function b64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// An unsigned token in JWT shape: the fake checks it by equality, the site only reads its claims.
const EXP = Math.floor(Date.UTC(2099, 0, 1) / 1000);
const ACCESS_TOKEN = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: USER.id, role: "authenticated", aud: "authenticated", exp: EXP, email: TEST_EMAIL })}.fake`;

const recording = JSON.parse(readFileSync(path.resolve(__dirname, "../../tests/fixtures/fred_dgs10.json"), "utf-8"));
const OBSERVATIONS = parseFredAnswer(recording).points.map((p) => ({
  observation_date: p.date,
  value: p.value,
  as_of: `${recording.realtime_start}T06:00:00Z`,
}));

const TABLES: Record<string, Record<string, unknown>[]> = {
  "core.series": [
    {
      id: DGS10.id, source_id: "fred", title: DGS10.title, short_title: DGS10.shortTitle, definition: DGS10.description,
      units: DGS10.units, unit_symbol: DGS10.unitSymbol, frequency: DGS10.frequency, transformation: "none",
      stale_after_business_days: 2, credit_line: DGS10.creditLine, source_url: DGS10.sourceUrl,
    },
  ],
  "core.sources": [{ id: "fred", shareable: true }],
  "core.run_status": [{ source_id: "fred", result: "success" }],
  "markets.observations_latest": OBSERVATIONS,
};

function send(req: IncomingMessage, res: ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, {
    "Access-Control-Allow-Origin": req.headers.origin ?? "*",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Content-Type": "application/json",
  });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function authorized(req: IncomingMessage): boolean {
  return req.headers.authorization === `Bearer ${ACCESS_TOKEN}`;
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of req) text += chunk;
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", FAKE_URL);
  if (req.method === "OPTIONS") return send(req, res, 204);

  if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
    const body = await readBody(req);
    if (body.email !== TEST_EMAIL || body.password !== TEST_PASSWORD) {
      return send(req, res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    return send(req, res, 200, {
      access_token: ACCESS_TOKEN, token_type: "bearer", expires_in: EXP - Math.floor(Date.now() / 1000),
      expires_at: EXP, refresh_token: "fake-refresh", user: USER,
    });
  }
  if (url.pathname === "/auth/v1/user") return authorized(req) ? send(req, res, 200, USER) : send(req, res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
  if (url.pathname === "/auth/v1/logout") return send(req, res, 204);

  if (url.pathname === "/rest/v1/rpc/app_role") return authorized(req) ? send(req, res, 200, "owner") : send(req, res, 200, null);

  const table = /^\/rest\/v1\/(\w+)$/.exec(url.pathname)?.[1];
  const schema = String(req.headers["accept-profile"] ?? "public");
  const rows = table ? TABLES[`${schema}.${table}`] : undefined;
  if (req.method === "GET" && rows) {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? rows.length);
    const page = rows.slice(offset, offset + limit);
    if (String(req.headers.accept ?? "").includes("vnd.pgrst.object")) {
      return page.length === 1 ? send(req, res, 200, page[0]) : send(req, res, 406, { code: "PGRST116", message: "not one row" });
    }
    return send(req, res, 200, page);
  }
  send(req, res, 404, { message: `the fake Supabase does not answer ${req.method} ${url.pathname}` });
}

export function startFakeSupabase(): Promise<Server> {
  const server = createServer((req, res) => {
    handle(req, res).catch(() => send(req, res, 500, { message: "fake failed" }));
  });
  return new Promise((resolve) => server.listen(FAKE_PORT, "127.0.0.1", () => resolve(server)));
}
