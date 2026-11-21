import neo4j, { Driver, Session } from "neo4j-driver";
import { EMBEDDING_DIMENSIONS } from "@/lib/ai/models";

declare global {
  // eslint-disable-next-line no-var
  var __workbaseNeo4jDriver: Driver | undefined;
  // eslint-disable-next-line no-var
  var __workbaseNeo4jStatus:
    | {
        online: boolean;
        checkedAt: number;
        schemaInitialized: boolean;
        lastError?: string;
      }
    | undefined;
}

const RECHECK_COOLDOWN_MS = 20_000;

export function getNeo4jDatabaseName(): string {
  return process.env.NEO4J_DATABASE || "neo4j";
}

export function getNeo4jDriver(): Driver | null {
  const uri = process.env.NEO4J_URI;
  const username = process.env.NEO4J_USERNAME;
  const password = process.env.NEO4J_PASSWORD;

  if (!uri || !username || !password) {
    return null;
  }

  if (!global.__workbaseNeo4jDriver) {
    global.__workbaseNeo4jDriver = neo4j.driver(
      uri,
      neo4j.auth.basic(username, password),
      {
        connectionTimeout: 4000,
        maxTransactionRetryTime: 4000,
        disableLosslessIntegers: true,
      },
    );
  }

  return global.__workbaseNeo4jDriver;
}

export async function checkNeo4jHealth(force = false): Promise<{
  online: boolean;
  uri: string | null;
  database: string;
  lastError?: string;
}> {
  const uri = process.env.NEO4J_URI || null;
  const database = getNeo4jDatabaseName();
  const driver = getNeo4jDriver();

  if (!driver || !uri) {
    return {
      online: false,
      uri,
      database,
      lastError: "NEO4J_URI / credentials not configured",
    };
  }

  const now = Date.now();
  const cached = global.__workbaseNeo4jStatus;
  if (!force && cached && now - cached.checkedAt < RECHECK_COOLDOWN_MS) {
    return {
      online: cached.online,
      uri,
      database,
      lastError: cached.lastError,
    };
  }

  let session: Session | null = null;
  try {
    session = driver.session({ database });
    await session.run("RETURN 1 AS ok");
    const schemaInitialized = cached?.schemaInitialized ?? false;
    global.__workbaseNeo4jStatus = {
      online: true,
      checkedAt: now,
      schemaInitialized,
    };
    if (!schemaInitialized) {
      await ensureNeo4jSchema(session);
      global.__workbaseNeo4jStatus.schemaInitialized = true;
    }
    return { online: true, uri, database };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    global.__workbaseNeo4jStatus = {
      online: false,
      checkedAt: now,
      schemaInitialized: false,
      lastError: message,
    };
    return { online: false, uri, database, lastError: message };
  } finally {
    if (session) {
      await session.close().catch(() => {});
    }
  }
}

export async function ensureNeo4jSchema(
  existingSession?: Session,
): Promise<void> {
  const driver = getNeo4jDriver();
  if (!driver) return;

  const session =
    existingSession ?? driver.session({ database: getNeo4jDatabaseName() });
  try {
    const statements = [
      "CREATE CONSTRAINT user_id_unique IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE",
      "CREATE CONSTRAINT user_email_unique IF NOT EXISTS FOR (u:User) REQUIRE u.email IS UNIQUE",
      "CREATE CONSTRAINT card_id_unique IF NOT EXISTS FOR (c:Card) REQUIRE c.id IS UNIQUE",
      "CREATE CONSTRAINT concept_id_unique IF NOT EXISTS FOR (n:Concept) REQUIRE n.id IS UNIQUE",
      "CREATE CONSTRAINT rule_id_unique IF NOT EXISTS FOR (r:Rule) REQUIRE r.id IS UNIQUE",
      "CREATE CONSTRAINT question_id_unique IF NOT EXISTS FOR (q:ExampleQuestion) REQUIRE q.id IS UNIQUE",
      "CREATE CONSTRAINT connector_id_unique IF NOT EXISTS FOR (t:ToolConnector) REQUIRE t.id IS UNIQUE",
      "CREATE CONSTRAINT invite_id_unique IF NOT EXISTS FOR (i:Invitation) REQUIRE i.id IS UNIQUE",
      "CREATE CONSTRAINT invite_token_unique IF NOT EXISTS FOR (i:Invitation) REQUIRE i.token IS UNIQUE",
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

export async function withNeo4jSession<T>(
  fn: (session: Session) => Promise<T>,
): Promise<T | null> {
  const health = await checkNeo4jHealth();
  if (!health.online) return null;
  const driver = getNeo4jDriver();
  if (!driver) return null;

  const session = driver.session({ database: getNeo4jDatabaseName() });
  try {
    return await fn(session);
  } catch (err) {
    global.__workbaseNeo4jStatus = {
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
