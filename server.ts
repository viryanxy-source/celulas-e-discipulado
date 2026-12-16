
// Standalone host for Células e Discipulado (slug celulas-e-discipulado).
// Reuses the app's built server bundle (vendor/actions.js) and built client
// (public/), re-implementing the small part of the Muse space runtime used:
// POST /actions, ctx.db() (Drizzle + libsql over local SQLite),
// ctx.blobs (local files under data/blobs, served at /blobs/<key>),
// ctx.invalidateQueries() as no-op.
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { Actions } from "./vendor/dist/actions.js";
import { mkdirSync, existsSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";

const PORT = Number(process.env.PORT || 8787);
const ROOT = new URL(".", import.meta.url).pathname;
const DB_PATH = process.env.DB_PATH || ROOT + "data/app.db";
const CLIENT_DIR = ROOT + "public";
const BLOB_DIR = process.env.BLOB_DIR || ROOT + "data/blobs";
mkdirSync(ROOT + "data", { recursive: true });
mkdirSync(BLOB_DIR, { recursive: true });

const client = createClient({ url: `file:${DB_PATH}` });
const db = drizzle(client);
await client.executeMultiple(`CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS entry_details (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL,
  text TEXT NOT NULL
);

DROP TABLE IF EXISTS entries;

DROP TABLE IF EXISTS entry_details;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'discipulo',
  person_id INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'discipulo',
  leader_id INTEGER,
  team_id INTEGER,
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  leader_id INTEGER,
  description TEXT NOT NULL DEFAULT '',
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cells (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  leader_id INTEGER,
  team_id INTEGER,
  weekday INTEGER NOT NULL DEFAULT 3,
  time TEXT NOT NULL DEFAULT '19:30',
  location TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT 'Geral',
  description TEXT NOT NULL DEFAULT '',
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cell_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cell_id INTEGER NOT NULL,
  person_id INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  book_id TEXT NOT NULL,
  book_name TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER,
  verse_text TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bible_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);





CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  leader_person_id INTEGER,
  created_by_user_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'aprendizagem',
  scope TEXT NOT NULL DEFAULT 'individual',
  team_id INTEGER,
  date TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '19:30',
  location TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meeting_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  person_id INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '19:30',
  location TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_by_user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL,
  area TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '18:00',
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);


`);

try { await client.execute("ALTER TABLE cells ADD COLUMN city TEXT NOT NULL DEFAULT ''"); } catch {}
try { await client.execute("ALTER TABLE cells ADD COLUMN status TEXT NOT NULL DEFAULT 'aprovada'"); } catch {}
try { await client.execute('ALTER TABLE cells ADD COLUMN requested_by_person_id INTEGER'); } catch {}
try { await client.execute('ALTER TABLE cells ADD COLUMN approver_person_id INTEGER'); } catch {}
try { await client.execute('ALTER TABLE users ADD COLUMN can_promote integer NOT NULL DEFAULT 0'); } catch {}
try { await client.execute('ALTER TABLE users ADD COLUMN can_schedule integer NOT NULL DEFAULT 0'); } catch {}
function blobPaths(key: string) {
  const safe = Buffer.from(key).toString("base64url");
  return { data: `${BLOB_DIR}/${safe}`, meta: `${BLOB_DIR}/${safe}.meta.json` };
}
const blobs = {
  async put(key: string, bytes: any, opts?: any) {
    const { data, meta } = blobPaths(key);
    const buf = Buffer.from(bytes);
    writeFileSync(data, buf);
    const etag = createHash("sha256").update(buf).digest("hex");
    writeFileSync(meta, JSON.stringify({ key, contentType: opts?.contentType || "application/octet-stream", size: buf.length, etag }));
    return { key, contentType: opts?.contentType || "application/octet-stream", size: buf.length, etag };
  },
  async head(key: string) {
    const { data, meta } = blobPaths(key);
    if (!existsSync(data) || !existsSync(meta)) return null;
    return JSON.parse(readFileSync(meta, "utf8"));
  },
  async getUrl(key: string) { return `/blobs/${encodeURIComponent(key)}`; },
  async delete(key: string) {
    const { data, meta } = blobPaths(key);
    rmSync(data, { force: true }); rmSync(meta, { force: true });
  },
  async list(prefix = "") {
    const out: any[] = [];
    for (const f of readdirSync(BLOB_DIR)) {
      if (!f.endsWith(".meta.json")) continue;
      try { const m = JSON.parse(readFileSync(`${BLOB_DIR}/${f}`, "utf8")); if (m.key.startsWith(prefix)) out.push(m); } catch {}
    }
    return out;
  },
};

const ctx: any = {
  slug: "celulas-e-discipulado",
  invocationId: crypto.randomUUID(),
  spaceDir: CLIENT_DIR,
  db: () => db,
  blobs,
  invalidateQueries: () => {},
  executePrivileged: async () => { throw new Error("privileged contracts are not available in the standalone host"); },
  viewer: undefined,
};

const MIME: Record<string,string> = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".ico":"image/x-icon",".pdf":"application/pdf"};

const server = Bun.serve({
  port: PORT, hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/health") return Response.json({ ok: true, app: "celulas-e-discipulado", actions: Object.keys(Actions) });
    if (url.pathname === "/actions" && req.method === "POST") {
      let body: any;
      try { body = await req.json(); } catch { return Response.json({ error: "invalid JSON body" }, { status: 400 }); }
      const def: any = (Actions as any)[body?.action];
      if (!def) return Response.json({ error: `unknown action: ${String(body?.action)}` }, { status: 404 });
      try {
        const args = def.request ? def.request.parse(body.args ?? {}) : (body.args ?? {});
        const result = await def.handler({ ...ctx, invocationId: crypto.randomUUID() }, args);
        let data = result;
        try { if (def.response) data = def.response.parse(result); } catch { data = result; }
        return Response.json({ data });
      } catch (err: any) {
        const message = err?.issues ? `validation failed: ${JSON.stringify(err.issues).slice(0,500)}` : (err?.message || "action failed");
        console.error(`[actions] ${body?.action} failed:`, message);
        return Response.json({ error: message }, { status: 400 });
      }
    }
    if (url.pathname.startsWith("/blobs/")) {
      const key = decodeURIComponent(url.pathname.slice(7));
      const head = await blobs.head(key);
      if (!head) return new Response("not found", { status: 404 });
      const { data } = blobPaths(key);
      return new Response(Bun.file(data), { headers: { "content-type": head.contentType, "cache-control": "private, max-age=3600" } });
    }
    let path = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    if (path.includes("..")) return new Response("not found", { status: 404 });
    const file = Bun.file(CLIENT_DIR + path);
    if (await file.exists()) {
      const ext = path.slice(path.lastIndexOf("."));
      return new Response(file, { headers: { "content-type": MIME[ext] || "application/octet-stream" } });
    }
    return new Response("not found", { status: 404 });
  },
});
console.log(`Células e Discipulado standalone on http://localhost:${server.port} (db: ${DB_PATH})`);
console.log(`Actions: ${Object.keys(Actions).join(", ")}`);
