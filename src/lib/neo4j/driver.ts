/**
 * @title Neo4j Aura Driver & Health Manager
 * @notice Manages singleton Neo4j Aura connections, database selection, and schema initialization.
 * @dev Caches connectivity checks briefly so paused Aura instances never block requests.
 */
import neo4j, { Driver, Session } from "neo4j-driver";
import { EMBEDDING_DIMENSIONS } from "@/lib/ai/models";

declare global {
  // eslint-disable-next-line no-var
  var __teamCheatSheetNeo4jDriver: Driver | undefined;
  // eslint-disable-next-line no-var
  var __teamCheatSheetNeo4jStatus:
    | {
        online: boolean;
        checkedAt: number;
        schemaInitialized: boolean;
        lastError?: string;
      }
    | undefined;
}

const RECHECK_COOLDOWN_MS = 20_000;

/**
 * @notice Resolves the configured Neo4j target database name, or `undefined` to use Aura's home database.
 */
export function getNeo4jDatabaseName(): string | undefined {
  if (process.env.NEO4J_DATABASE?.trim()) {
    return process.env.NEO4J_DATABASE.trim();
  }
  if (process.env.AURA_INSTANCEID?.trim()) {
    return process.env.AURA_INSTANCEID.trim();
  }
  return undefined;
}

/**
 * @notice Returns a singleton Neo4j driver when credentials are present.
 * @return Configured Neo4j `Driver` or `null` when env vars are missing.
 */
export function getNeo4jDriver(): Driver | null {
  if (
    process.env.TCS_DISABLE_NEO4J === "1" ||
    process.env.TCS_DATA_DIR?.includes("tcs-e2e-")
  ) {
    return null;
  }

  const uri = process.env.NEO4J_URI;
  const username = process.env.NEO4J_USERNAME;
  const password = process.env.NEO4J_PASSWORD;

  if (!uri || !username || !password) {
    return null;
  }

  if (!global.__teamCheatSheetNeo4jDriver) {
    global.__teamCheatSheetNeo4jDriver = neo4j.driver(
      uri,
      neo4j.auth.basic(username, password),
      {
        connectionTimeout: 4000,
        maxTransactionRetryTime: 4000,
        disableLosslessIntegers: true,
      },
    );
  }

  return global.__teamCheatSheetNeo4jDriver;
}

/**
 * @notice Verifies Neo4j Aura connectivity and initializes constraints on first connect.
 * @param force Bypass the 20-second health check cooldown when true.
 * @return Connectivity status, URI, database name, and last error if offline.
 */
export async function checkNeo4jHealth(force = false): Promise<{
  online: boolean;
  uri: string | null;
  database: string;
  lastError?: string;
}> {
  const uri = process.env.NEO4J_URI || null;
  const dbName = getNeo4jDatabaseName();
  const databaseLabel = dbName || "default";
  const driver = getNeo4jDriver();

  if (!driver || !uri) {
    return {
      online: false,
      uri,
      database: databaseLabel,
      lastError: "NEO4J_URI or credentials not configured",
    };
  }

  const now = Date.now();
  const cached = global.__teamCheatSheetNeo4jStatus;
  if (!force && cached && now - cached.checkedAt < RECHECK_COOLDOWN_MS) {
    return {
      online: cached.online,
      uri,
      database: databaseLabel,
      lastError: cached.lastError,
    };
  }

  let session: Session | null = null;
  try {
    session = driver.session(dbName ? { database: dbName } : undefined);
    await session.run("RETURN 1 AS ok");
    const schemaInitialized = cached?.schemaInitialized ?? false;
    global.__teamCheatSheetNeo4jStatus = {
      online: true,
      checkedAt: now,
      schemaInitialized,
    };
    if (!schemaInitialized) {
      await ensureNeo4jSchema(session);
      global.__teamCheatSheetNeo4jStatus.schemaInitialized = true;
    }
    return { online: true, uri, database: databaseLabel };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    global.__teamCheatSheetNeo4jStatus = {
      online: false,
      checkedAt: now,
      schemaInitialized: false,
      lastError: message,
    };
    return { online: false, uri, database: databaseLabel, lastError: message };
  } finally {
    if (session) {
      await session.close().catch(() => {});
    }
  }
}

/**
 * @notice Creates idempotent node uniqueness constraints and the Neo4j vector index.
 * @param existingSession Optional active Neo4j session to reuse.
 */
export async function ensureNeo4jSchema(
  existingSession?: Session,
): Promise<void> {
  const driver = getNeo4jDriver();
  if (!driver) return;

  const dbName = getNeo4jDatabaseName();
  const session =
    existingSession ??
    driver.session(dbName ? { database: dbName } : undefined);
  try {
    const statements = [
      "CREATE CONSTRAINT user_id_unique IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE",
      "CREATE CONSTRAINT user_email_unique IF NOT EXISTS FOR (u:User) REQUIRE u.email IS UNIQUE",
      "CREATE CONSTRAINT org_id_unique IF NOT EXISTS FOR (o:Organization) REQUIRE o.id IS UNIQUE",
      "CREATE CONSTRAINT team_id_unique IF NOT EXISTS FOR (tm:Team) REQUIRE tm.id IS UNIQUE",
      "CREATE CONSTRAINT org_invite_id_unique IF NOT EXISTS FOR (oi:OrgInvitation) REQUIRE oi.id IS UNIQUE",
      "CREATE CONSTRAINT card_id_unique IF NOT EXISTS FOR (c:Card) REQUIRE c.id IS UNIQUE",
      "CREATE CONSTRAINT concept_id_unique IF NOT EXISTS FOR (n:Concept) REQUIRE n.id IS UNIQUE",
      "CREATE CONSTRAINT rule_id_unique IF NOT EXISTS FOR (r:Rule) REQUIRE r.id IS UNIQUE",
      "CREATE CONSTRAINT question_id_unique IF NOT EXISTS FOR (q:ExampleQuestion) REQUIRE q.id IS UNIQUE",
      "CREATE CONSTRAINT connector_id_unique IF NOT EXISTS FOR (t:ToolConnector) REQUIRE t.id IS UNIQUE",
      "CREATE CONSTRAINT invite_id_unique IF NOT EXISTS FOR (i:Invitation) REQUIRE i.id IS UNIQUE",
      "CREATE CONSTRAINT invite_token_unique IF NOT EXISTS FOR (i:Invitation) REQUIRE i.token IS UNIQUE",
      "CREATE CONSTRAINT graph_record_key_unique IF NOT EXISTS FOR (gr:GraphRecord) REQUIRE gr.recordKey IS UNIQUE",
      "CREATE CONSTRAINT audit_event_id_unique IF NOT EXISTS FOR (e:AuditEvent) REQUIRE e.id IS UNIQUE",
      "CREATE CONSTRAINT audit_citation_id_unique IF NOT EXISTS FOR (n:AuditCitation) REQUIRE n.id IS UNIQUE",
      "CREATE INDEX audit_event_created IF NOT EXISTS FOR (e:AuditEvent) ON (e.createdAt)",
      `CREATE VECTOR INDEX concept_embeddings IF NOT EXISTS FOR (n:Concept) ON (n.embedding) OPTIONS {indexConfig: {\`vector.dimensions\`: ${EMBEDDING_DIMENSIONS}, \`vector.similarity_function\`: 'cosine'}}`,
    ];

    for (const cypher of statements) {
      await session.run(cypher);
    }
  } finally {
    if (!existingSession) {
      await session.close();
    }
  }
}

/**
 * @notice Executes a callback inside a managed Neo4j session when Aura is online.
 * @param fn Async callback receiving an open Neo4j `Session`.
 * @return Callback result, or `null` if Neo4j is unreachable.
 */
export async function withNeo4jSession<T>(
  fn: (session: Session) => Promise<T>,
): Promise<T | null> {
  const health = await checkNeo4jHealth();
  if (!health.online) return null;
  const driver = getNeo4jDriver();
  if (!driver) return null;

  const dbName = getNeo4jDatabaseName();
  const session = driver.session(dbName ? { database: dbName } : undefined);
  try {
    return await fn(session);
  } catch (err) {
    global.__teamCheatSheetNeo4jStatus = {
      online: false,
      checkedAt: Date.now(),
      schemaInitialized: false,
      lastError: err instanceof Error ? err.message : String(err),
    };
    return null;
  } finally {
    await session.close().catch(() => {});
  }
}
