/**
 * Share links for DCC Agent conversations.
 *
 *   POST   /api/dcc-share            body {thread, title?}  -> {id, url, delete_token}
 *   GET    /api/dcc-share?id=...                            -> {id, title, created_at, thread}
 *   DELETE /api/dcc-share?id=...&token=...                  -> {deleted: true}
 *
 * A share is a frozen snapshot: later messages in the sharer's chat never reach it. The id is
 * 128 random bits, so the link itself is the only way in (nothing lists shares). Deleting needs
 * the token handed back at creation, kept in the sharer's browser; only its SHA-256 is stored.
 *
 * Storage: a `dcc_chat_shares` table (DCC_SHARE_TABLE overrides the name), created on first use, in
 * the Postgres database at DCC_SHARE_DATABASE_URL. Without that env var, sharing answers 503 and the
 * UI says so.
 */
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";

const MAX_BYTES = 1_000_000; // a long conversation with scripts and previews fits well under this
const MAX_ITEMS = 200;

const TABLE = process.env.DCC_SHARE_TABLE || "dcc_chat_shares";
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(TABLE)) throw new Error(`DCC_SHARE_TABLE is not a plain table name: ${TABLE}`);

let pool: pg.Pool | null = null;
let tableReady: Promise<void> | null = null;

function db(): pg.Pool | null {
  const url = process.env.DCC_SHARE_DATABASE_URL;
  if (!url) return null;
  if (!pool) {
    pool = new pg.Pool({
      connectionString: url,
      max: 2,
      // Managed Postgres (Neon etc.) requires TLS; a local URL with sslmode=disable still works.
      ssl: /sslmode=disable/.test(url) ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

function ensureTable(p: pg.Pool): Promise<void> {
  if (!tableReady) {
    tableReady = p
      .query(
        `CREATE TABLE IF NOT EXISTS ${TABLE} (
           id TEXT PRIMARY KEY,
           created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
           title TEXT,
           thread JSONB NOT NULL,
           delete_token_sha256 TEXT NOT NULL,
           views INTEGER NOT NULL DEFAULT 0
         )`,
      )
      .then(() => undefined)
      .catch((e) => {
        tableReady = null; // retry on the next request
        throw e;
      });
  }
  return tableReady;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(id);

function origin(req: any): string {
  const proto = (req.headers["x-forwarded-proto"] as string) || "https";
  const host = (req.headers["x-forwarded-host"] as string) || req.headers.host;
  return `${proto}://${host}`;
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  const p = db();
  if (!p) {
    res.status(503).json({ error: "Sharing isn't set up on this site (DCC_SHARE_DATABASE_URL is not set)." });
    return;
  }
  try {
    await ensureTable(p);

    if (req.method === "POST") {
      let body = req.body;
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          res.status(400).json({ error: "invalid JSON body" });
          return;
        }
      }
      const thread = body?.thread;
      if (!Array.isArray(thread) || thread.length === 0 || thread.length > MAX_ITEMS) {
        res.status(400).json({ error: `\`thread\` must be a non-empty array of at most ${MAX_ITEMS} items` });
        return;
      }
      const json = JSON.stringify(thread);
      if (Buffer.byteLength(json) > MAX_BYTES) {
        res.status(413).json({ error: "This conversation is too large to share (over 1 MB)." });
        return;
      }
      const title = typeof body?.title === "string" ? body.title.slice(0, 200) : null;
      const id = randomBytes(16).toString("base64url");
      const deleteToken = randomBytes(24).toString("base64url");
      await p.query(
        `INSERT INTO ${TABLE} (id, title, thread, delete_token_sha256) VALUES ($1, $2, $3::jsonb, $4)`,
        [id, title, json, sha256(deleteToken)],
      );
      res.status(201).json({ id, url: `${origin(req)}/dcc-agent/share/${id}`, delete_token: deleteToken });
      return;
    }

    const id = req.query?.id;
    if (!validId(id)) {
      res.status(400).json({ error: "missing or malformed `id`" });
      return;
    }

    if (req.method === "GET") {
      const r = await p.query(
        `UPDATE ${TABLE} SET views = views + 1 WHERE id = $1 RETURNING id, title, created_at, thread`,
        [id],
      );
      if (r.rowCount === 0) {
        res.status(404).json({ error: "This shared conversation doesn't exist, or its owner stopped sharing it." });
        return;
      }
      res.status(200).json(r.rows[0]);
      return;
    }

    if (req.method === "DELETE") {
      const token = req.query?.token;
      if (typeof token !== "string" || !token) {
        res.status(400).json({ error: "missing `token`" });
        return;
      }
      const r = await p.query(`DELETE FROM ${TABLE} WHERE id = $1 AND delete_token_sha256 = $2`, [
        id,
        sha256(token),
      ]);
      if (r.rowCount === 0) {
        res.status(404).json({ error: "No share with that id and token." });
        return;
      }
      res.status(200).json({ deleted: true });
      return;
    }

    res.status(405).json({ error: "GET, POST or DELETE only" });
  } catch (e: any) {
    res.status(500).json({ error: `Sharing failed: ${e?.message || String(e)}` });
  }
}
