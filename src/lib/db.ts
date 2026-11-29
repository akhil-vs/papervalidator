import { readdir, readFile } from "node:fs/promises";
import { setDefaultResultOrder } from "node:dns";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { ExamError } from "./errors";

setDefaultResultOrder("ipv4first");

let pool: pg.Pool | undefined;
let poolUrl = "";
let poolInsecure = false;
let preferInsecure = false;
let local: Promise<PGlite> | undefined;
let localChain: Promise<unknown> = Promise.resolve();
const schemaReady = new Map<string, Promise<void>>();

export type Row = Record<string, unknown>;
export type Query = <T = Row>(text: string, params?: unknown[]) => Promise<T[]>;

const CERT_ERRORS = new Set([
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
]);

export function connectionStringFrom(env: Record<string, string | undefined>): string {
  const configured = env.DATABASE_URL?.trim() || env.POSTGRES_URL?.trim() || "";
  if (configured) return configured;
  const host = env.PGHOST?.trim() ?? "";
  const user = env.PGUSER?.trim() ?? "";
  const database = env.PGDATABASE?.trim() ?? "";
  if (!host || !user || !database) return "";
  const port = env.PGPORT?.trim() || "5432";
  const password = env.PGPASSWORD ?? "";
  const sslmode = env.PGSSLMODE?.trim() || "require";
  const auth = `${encodeURIComponent(user)}:${encodeURIComponent(password)}`;
  return `postgresql://${auth}@${host}:${port}/${encodeURIComponent(database)}?sslmode=${encodeURIComponent(sslmode)}`;
}

function databaseUrl(): string {
  return connectionStringFrom(process.env);
}

function assertConfigured(url: string) {
  if (url === "" && process.env.NODE_ENV === "production") {
    throw new ExamError(503, "The exam store is not set up. DATABASE_URL is required in production.");
  }
}

function errorCode(error: unknown): string {
  if (typeof error === "object" && error && "code" in error) return String((error as { code: unknown }).code);
  return "";
}

function isCertError(error: unknown): boolean {
  return CERT_ERRORS.has(errorCode(error));
}

function clientConfig(url: string, insecure: boolean): pg.ClientConfig {
  if (!insecure) return { connectionString: url, connectionTimeoutMillis: 10_000 };
  let connectionString = url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("sslmode");
    connectionString = parsed.toString();
  } catch {
    connectionString = url.replace(/([?&])sslmode=[^&]*&?/g, "$1").replace(/[?&]$/, "");
  }
  return { connectionString, connectionTimeoutMillis: 10_000, ssl: { rejectUnauthorized: false } };
}

function rememberInsecure() {
  preferInsecure = true;
  if (pool && !poolInsecure) {
    const previous = pool;
    pool = undefined;
    poolUrl = "";
    void previous.end().catch(() => undefined);
  }
}

async function openClient(url: string): Promise<pg.Client> {
  const client = new pg.Client(clientConfig(url, preferInsecure));
  try {
    await client.connect();
    return client;
  } catch (error) {
    await client.end().catch(() => undefined);
    if (preferInsecure || !isCertError(error)) throw error;
    rememberInsecure();
    const retry = new pg.Client(clientConfig(url, true));
    try {
      await retry.connect();
      return retry;
    } catch (retryError) {
      await retry.end().catch(() => undefined);
      throw retryError;
    }
  }
}

async function connectPooled(url: string): Promise<pg.PoolClient> {
  try {
    return await poolFor(url).connect();
  } catch (error) {
    if (preferInsecure || !isCertError(error)) throw error;
    rememberInsecure();
    return poolFor(url).connect();
  }
}

function poolFor(url: string): pg.Pool {
  const insecure = preferInsecure;
  if (!pool || poolUrl !== url || poolInsecure !== insecure) {
    if (pool) void pool.end().catch(() => undefined);
    pool = new pg.Pool({ ...clientConfig(url, insecure), max: 5 });
    pool.on("error", (error: unknown) => {
      console.error(error instanceof Error ? error.name : "Error");
    });
    poolUrl = url;
    poolInsecure = insecure;
  }
  return pool;
}

async function queryPool<T>(url: string, text: string, params: unknown[]): Promise<T[]> {
  try {
    return (await poolFor(url).query(text, params)).rows as T[];
  } catch (error) {
    if (preferInsecure || !isCertError(error)) throw error;
    rememberInsecure();
    return (await poolFor(url).query(text, params)).rows as T[];
  }
}

function migrationUrls(url: string): string[] {
  const values = [url, process.env.DATABASE_URL_UNPOOLED?.trim(), process.env.POSTGRES_URL_NON_POOLING?.trim()];
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function sqlStatements(sqlText: string): string[] {
  return sqlText
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.split("\n").some((line) => line.trim() !== "" && !line.trim().startsWith("--")));
}

async function openMigrationClient(url: string): Promise<pg.Client> {
  let last: unknown;
  for (const candidate of migrationUrls(url)) {
    try {
      return await openClient(candidate);
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

async function applyMigrations(url: string): Promise<void> {
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  if (files.length === 0) return;
  const client = await openMigrationClient(url);
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    for (const file of files) {
      if (done.has(file)) continue;
      for (const statement of sqlStatements(await readFile(`migrations/${file}`, "utf8"))) {
        await client.query(statement);
      }
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

function ensureSchema(url: string): Promise<void> {
  const existing = schemaReady.get(url);
  if (existing) return existing;
  const pending = applyMigrations(url).catch((error: unknown) => {
    schemaReady.delete(url);
    throw error;
  });
  schemaReady.set(url, pending);
  return pending;
}

export async function sql<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const url = databaseUrl();
  assertConfigured(url);
  if (url !== "") {
    await ensureSchema(url);
    return queryPool<T>(url, text, params);
  }
  return enqueue(() => localQuery<T>(text, params));
}

export async function withTransaction<T>(fn: (query: Query) => Promise<T>): Promise<T> {
  const url = databaseUrl();
  assertConfigured(url);
  if (url !== "") {
    await ensureSchema(url);
    const client = await connectPooled(url);
    try {
      await client.query("begin");
      const query: Query = async <R = Row>(text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as R[];
      const result = await fn(query);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  return enqueue(async () => {
    const db = await startLocal();
    await db.exec("begin");
    try {
      const query: Query = async <R = Row>(text: string, params: unknown[] = []) =>
        (await db.query<R>(text, params)).rows;
      const result = await fn(query);
      await db.exec("commit");
      return result;
    } catch (error) {
      await db.exec("rollback");
      throw error;
    }
  });
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = localChain.then(fn, fn);
  localChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function localQuery<T>(text: string, params: unknown[]): Promise<T[]> {
  const db = await startLocal();
  return (await db.query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  local ??= openLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return local;
}

async function openLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
