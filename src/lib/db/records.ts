/**
 * @title Durable workspace records
 * @notice Stores accounts, organisations, skill cards, and invitations in Neon Postgres. Neo4j is not the source of truth for these rows.
 */
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

type Sql = NeonQueryFunction<false, false>;

let sqlClient: Sql | null = null;
let schemaReady: Promise<void> | null = null;

export function postgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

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
        CREATE TABLE IF NOT EXISTS app_records (
          record_key text PRIMARY KEY,
          collection text NOT NULL,
          entity_id text NOT NULL,
          raw_json jsonb NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await db`
        CREATE INDEX IF NOT EXISTS app_records_collection_idx
        ON app_records (collection)
      `;
      await db`
        CREATE TABLE IF NOT EXISTS app_record_tombstones (
          record_key text PRIMARY KEY,
          deleted_at timestamptz NOT NULL DEFAULT now()
        )
      `;
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

export type StoredRecord = {
  collection: string;
  entityId: string;
  rawJson: string;
};

/**
 * @notice Returns every stored record, or null when Postgres is not configured or cannot be reached.
 */
export async function listStoredRecords(): Promise<StoredRecord[] | null> {
  const db = getSql();
  if (!db) return null;
  try {
    await ensureSchema(db);
    const rows = await db`
      SELECT collection, entity_id, raw_json
      FROM app_records
    `;
    return rows.map((row) => ({
      collection: String(row.collection),
      entityId: String(row.entity_id),
      rawJson:
        typeof row.raw_json === "string"
          ? row.raw_json
          : JSON.stringify(row.raw_json),
    }));
  } catch (error) {
    console.error(
      "[postgres] Could not list records:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * @notice Keys that were deleted and must not be copied back from Neo4j.
 */
export async function listTombstoneKeys(): Promise<Set<string>> {
  const db = getSql();
  if (!db) return new Set();
  try {
    await ensureSchema(db);
    const rows = await db`SELECT record_key FROM app_record_tombstones`;
    return new Set(rows.map((row) => String(row.record_key)));
  } catch {
    return new Set();
  }
}

/**
 * @notice Writes one account, organisation, card, or invitation. Returns false when Postgres is not configured.
 */
export async function upsertStoredRecord(
  collection: string,
  item: { id: string },
): Promise<boolean> {
  const db = getSql();
  if (!db) return false;
  await ensureSchema(db);
  const recordKey = `${collection}:${item.id}`;
  const raw = JSON.stringify(item);
  await db`
    INSERT INTO app_records (record_key, collection, entity_id, raw_json, updated_at)
    VALUES (${recordKey}, ${collection}, ${item.id}, ${raw}::jsonb, now())
    ON CONFLICT (record_key) DO UPDATE
    SET raw_json = EXCLUDED.raw_json,
        collection = EXCLUDED.collection,
        entity_id = EXCLUDED.entity_id,
        updated_at = now()
  `;
  await db`DELETE FROM app_record_tombstones WHERE record_key = ${recordKey}`;
  return true;
}

/**
 * @notice Removes a record and remembers the deletion so a later Neo4j backfill cannot restore it.
 */
export async function deleteStoredRecord(
  collection: string,
  entityId: string,
): Promise<void> {
  const db = getSql();
  if (!db) return;
  await ensureSchema(db);
  const recordKey = `${collection}:${entityId}`;
  await db`DELETE FROM app_records WHERE record_key = ${recordKey}`;
  await db`
    INSERT INTO app_record_tombstones (record_key, deleted_at)
    VALUES (${recordKey}, now())
    ON CONFLICT (record_key) DO UPDATE SET deleted_at = now()
  `;
}
