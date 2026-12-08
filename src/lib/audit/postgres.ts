/**
 * @title Audit Postgres fallback
 * @notice Stores audit events only when Neo4j cannot accept the write. Kept out of app_records so history is not hydrated into the graph cache.
 */
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { AuditEvent } from "@/lib/types";

type Sql = NeonQueryFunction<false, false>;

let sqlClient: Sql | null = null;
let schemaReady: Promise<void> | null = null;

function getSql(): Sql | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!sqlClient) sqlClient = neon(url);
  return sqlClient;
}

async function ensureSchema(db: Sql): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await db`
        CREATE TABLE IF NOT EXISTS audit_events (
          id text PRIMARY KEY,
          created_at timestamptz NOT NULL,
          raw_json jsonb NOT NULL
        )
      `;
      await db`
        CREATE INDEX IF NOT EXISTS audit_events_created_idx
        ON audit_events (created_at DESC)
      `;
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

export async function insertAuditEventFallback(
  event: AuditEvent,
): Promise<boolean> {
  const db = getSql();
  if (!db) return false;
  try {
    await ensureSchema(db);
    const raw = JSON.stringify(event);
    await db`
      INSERT INTO audit_events (id, created_at, raw_json)
      VALUES (${event.id}, ${event.createdAt}, ${raw}::jsonb)
      ON CONFLICT (id) DO NOTHING
    `;
    return true;
  } catch (error) {
    console.error(
      "[audit] Postgres fallback failed:",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

export async function listAuditEventFallbacks(
  limit = 80,
): Promise<AuditEvent[]> {
  const db = getSql();
  if (!db) return [];
  try {
    await ensureSchema(db);
    const rows = await db`
      SELECT raw_json
      FROM audit_events
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    return rows
      .map((row) => parseEvent(row.raw_json))
      .filter((event): event is AuditEvent => Boolean(event));
  } catch (error) {
    console.error(
      "[audit] Could not list Postgres fallback:",
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

export async function getAuditEventFallback(
  id: string,
): Promise<AuditEvent | null> {
  const db = getSql();
  if (!db) return null;
  try {
    await ensureSchema(db);
    const rows = await db`
      SELECT raw_json
      FROM audit_events
      WHERE id = ${id}
      LIMIT 1
    `;
    return parseEvent(rows[0]?.raw_json);
  } catch {
    return null;
  }
}

function parseEvent(raw: unknown): AuditEvent | null {
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!value || typeof value !== "object" || !("id" in value)) return null;
    return value as AuditEvent;
  } catch {
    return null;
  }
}
