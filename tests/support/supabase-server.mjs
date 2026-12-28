// A small stand-in for Supabase's HTTP API: just the parts of PostgREST and Auth
// that this app calls, backed by the real schema. Never used outside tests.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createTestDatabase, queryAs } from "./database.mjs";
import { ADMIN, ANON_KEY, OTHER_OWNER, OWNER, seed, SERVICE_ROLE_KEY } from "./fixtures.mjs";

/** Everyone with a login, and the unused links they were sent. Reset with the database. */
const USERS = [];
const LINKS = new Map();
function resetUsers() {
  USERS.splice(0, USERS.length, ...[OWNER, OTHER_OWNER, ADMIN].map((user) => ({ ...user, lastSignInAt: "2026-01-01T00:00:00Z" })));
  LINKS.clear();
}
const OPERATORS = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=", ilike: "ilike" };
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

function identifier(value) {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error(`Unsupported identifier: ${value}`);
  return `"${value}"`;
}

function selectList(value) {
  return !value || value === "*" ? "*" : value.split(",").map(identifier).join(", ");
}

function buildWhere(searchParams, params) {
  const clauses = [];
  for (const [column, raw] of searchParams) {
    if (RESERVED.has(column)) continue;
    const name = identifier(column);
    const [, not, operator, value] = /^(not\.)?([a-z]+)\.(.*)$/s.exec(raw) ?? [];
    let clause;
    if (operator === "is" && value === "null") {
      clause = `${name} is null`;
    } else if (operator === "in") {
      const values = value.slice(1, -1).split(",").filter(Boolean).map((item) => item.replace(/^"|"$/g, ""));
      clause = values.length ? `${name} in (${values.map((item) => `$${params.push(item)}`).join(", ")})` : "false";
    } else if (OPERATORS[operator]) {
      clause = `${name} ${OPERATORS[operator]} $${params.push(value)}`;
    } else {
      throw new Error(`Unsupported filter: ${column}=${raw}`);
    }
    clauses.push(not ? `not (${clause})` : clause);
  }
  return clauses.length ? ` where ${clauses.join(" and ")}` : "";
}

function buildQuery(method, table, searchParams, body, prefer) {
  const target = `public.${identifier(table)}`;
  const params = [];

  if (method === "GET") {
    let sql = `select ${selectList(searchParams.get("select"))} from ${target}${buildWhere(searchParams, params)}`;
    const order = searchParams.get("order");
    if (order) {
      const [column, direction] = order.split(".");
      sql += ` order by ${identifier(column)} ${direction === "desc" ? "desc" : "asc"}`;
    }
    if (searchParams.has("limit")) sql += ` limit ${Number(searchParams.get("limit"))}`;
    return { sql, params };
  }

  const returning = ` returning ${selectList(searchParams.get("select"))}`;
  if (method === "DELETE") return { sql: `delete from ${target}${buildWhere(searchParams, params)}${returning}`, params };

  if (method === "PATCH") {
    const assignments = Object.entries(body).map(([column, value]) => `${identifier(column)} = $${params.push(value)}`);
    return { sql: `update ${target} set ${assignments.join(", ")}${buildWhere(searchParams, params)}${returning}`, params };
  }

  const rows = Array.isArray(body) ? body : [body];
  const columns = Object.keys(rows[0]);
  const values = rows.map((row) => `(${columns.map((column) => `$${params.push(row[column])}`).join(", ")})`);
  let conflict = "";
  if (prefer.includes("resolution=merge-duplicates")) {
    const updates = columns.map((column) => `${identifier(column)} = excluded.${identifier(column)}`);
    conflict = ` on conflict (${searchParams.get("on_conflict").split(",").map(identifier).join(", ")}) do update set ${updates.join(", ")}`;
  }
  return {
    sql: `insert into ${target} (${columns.map(identifier).join(", ")}) values ${values.join(", ")}${conflict}${returning}`,
    params,
  };
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function createSession(user) {
  user.lastSignInAt = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp: expiresAt, role: "authenticated" })}.${encode("test")}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: `refresh-${user.id}`,
    user: toAuthUser(user),
  };
}

function toAuthUser(user) {
  return { id: user.id, aud: "authenticated", role: "authenticated", email: user.email, user_metadata: user.metadata ?? {}, app_metadata: {}, last_sign_in_at: user.lastSignInAt, created_at: "2026-01-01T00:00:00Z" };
}

function userFromToken(token) {
  try {
    const { sub } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return USERS.find((user) => user.id === sub) ?? null;
  } catch {
    return null;
  }
}

async function readBody(request) {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text ? JSON.parse(text) : null;
}

export async function startSupabaseServer({ port = 0 } = {}) {
  const db = await createTestDatabase();
  await seed(db);
  resetUsers();
  /** Tests add a table name here to make every request for it fail. */
  const failingTables = new Set();

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const token = (request.headers.authorization ?? "").replace(/^Bearer /, "");
    const send = (status, body) => {
      response.writeHead(status, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": request.headers.origin ?? "*",
        "Access-Control-Allow-Headers": request.headers["access-control-request-headers"] ?? "*",
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      });
      response.end(body === undefined ? "" : JSON.stringify(body));
    };

    try {
      if (request.method === "OPTIONS") return send(204);
      if (url.pathname === "/health") return send(200, { ok: true });
      const body = await readBody(request);

      if (url.pathname === "/test/reset") {
        failingTables.clear();
        await seed(db);
        resetUsers();
        return send(200, { ok: true });
      }
      if (url.pathname === "/test/fail") {
        failingTables.clear();
        for (const table of body.tables) failingTables.add(table);
        return send(200, { ok: true });
      }
      if (url.pathname === "/auth/v1/token") {
        const user = USERS.find((item) => item.email === body.email && item.password === body.password);
        return user ? send(200, createSession(user)) : send(400, { code: "invalid_credentials", msg: "Invalid login credentials" });
      }
      if (url.pathname === "/auth/v1/user") {
        const user = userFromToken(token);
        if (user && request.method === "PUT") user.password = body.password;
        return user ? send(200, toAuthUser(user)) : send(401, { code: "bad_jwt", msg: "Invalid token" });
      }
      if (url.pathname === "/auth/v1/admin/generate_link" && token === SERVICE_ROLE_KEY) {
        let user = USERS.find((item) => item.email === body.email);
        if (body.type === "invite" && user?.lastSignInAt) return send(422, { error_code: "email_exists", msg: "Already registered" });
        if (body.type === "recovery" && !user) return send(404, { error_code: "user_not_found", msg: "User not found" });
        if (!user) {
          user = { id: randomUUID(), email: body.email, metadata: body.data };
          USERS.push(user);
          await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [user.id, user.email, body.data ?? {}]);
        }
        const hashedToken = randomUUID();
        LINKS.set(hashedToken, { user, type: body.type });
        return send(200, { ...toAuthUser(user), action_link: "", email_otp: "", hashed_token: hashedToken, redirect_to: "", verification_type: body.type });
      }
      if (url.pathname === "/auth/v1/verify") {
        const link = LINKS.get(body.token_hash);
        if (!link || link.type !== body.type) return send(403, { error_code: "otp_expired", msg: "Email link is invalid or has expired" });
        LINKS.delete(body.token_hash);
        return send(200, createSession(link.user));
      }
      if (url.pathname === "/test/links") return send(200, [...LINKS].map(([hashedToken, link]) => ({ token: hashedToken, kind: link.type, email: link.user.email })));
      if (url.pathname.startsWith("/auth/v1/admin/users/") && token === SERVICE_ROLE_KEY) {
        const user = USERS.find((item) => url.pathname.endsWith(item.id));
        return user ? send(200, toAuthUser(user)) : send(404, { code: "user_not_found", msg: "User not found" });
      }
      if (url.pathname === "/auth/v1/logout") return send(204);

      const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
      if (rpc) {
        const names = Object.keys(body ?? {});
        const args = names.map((name, index) => `${identifier(name)} => $${index + 1}`).join(", ");
        const role = token === SERVICE_ROLE_KEY ? "service_role" : userFromToken(token) ? "authenticated" : "anon";
        const { rows } = await queryAs(db, { role }, `select public.${identifier(rpc)}(${args}) as result`, Object.values(body ?? {}));
        return send(200, rows[0].result);
      }

      const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
      if (!table) return send(404, { message: `Not implemented: ${url.pathname}` });
      if (failingTables.has(table)) return send(500, { code: "XX000", message: "Simulated database failure" });

      const user = userFromToken(token);
      const identity = token === SERVICE_ROLE_KEY
        ? { role: "service_role" }
        : user ? { role: "authenticated", userId: user.id } : { role: "anon" };
      const prefer = request.headers.prefer ?? "";
      const { sql, params } = buildQuery(request.method, table, url.searchParams, body, prefer);
      // Let Postgres write the JSON, as PostgREST does, so dates and times have the same format.
      const result = await queryAs(db, identity, `with result as (${sql}) select row_to_json(result) as row from result`, params);
      const rows = result.rows.map((item) => item.row);

      if ((request.headers.accept ?? "").includes("vnd.pgrst.object")) {
        if (rows.length !== 1) {
          return send(406, { code: "PGRST116", details: `The result contains ${rows.length} rows`, message: "Cannot coerce the result to a single JSON object" });
        }
        return send(request.method === "POST" ? 201 : 200, rows[0]);
      }
      if (request.method !== "GET" && !prefer.includes("return=representation")) return send(204);
      return send(request.method === "POST" ? 201 : 200, rows);
    } catch (error) {
      return send(400, { code: error.code ?? "XX000", message: error.message });
    }
  });

  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    db,
    failingTables,
    resetUsers,
    url: `http://127.0.0.1:${server.address().port}`,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startSupabaseServer({ port: Number(process.env.PORT ?? 54329) });
  console.log(`Test Supabase listening on ${url} (anon key: ${ANON_KEY})`);
}
