/**
 * @title Neo4j Schema & Vector Index Initializer
 * @notice Creates uniqueness constraints and the 1536-dim concept vector index on Neo4j Aura.
 * @dev Safe to run repeatedly (`IF NOT EXISTS`). Falls back gracefully if Aura is still provisioning.
 */
import neo4j from "neo4j-driver";

const uri = process.env.NEO4J_URI;
const username = process.env.NEO4J_USERNAME;
const password = process.env.NEO4J_PASSWORD;
const database =
  process.env.NEO4J_DATABASE?.trim() ||
  process.env.AURA_INSTANCEID?.trim() ||
  undefined;

if (!uri || !username || !password) {
  console.error("Missing NEO4J_URI, NEO4J_USERNAME, or NEO4J_PASSWORD in .env");
  process.exit(1);
}

const driver = neo4j.driver(uri, neo4j.auth.basic(username, password), {
  connectionTimeout: 8000,
});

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
  "CREATE VECTOR INDEX concept_embeddings IF NOT EXISTS FOR (n:Concept) ON (n.embedding) OPTIONS {indexConfig: {`vector.dimensions`: 1536, `vector.similarity_function`: 'cosine'}}",
];

try {
  const session = driver.session(database ? { database } : undefined);
  try {
    await session.run("RETURN 1 AS ok");
    for (const cypher of statements) {
      await session.run(cypher);
      console.log("Applied:", cypher.slice(0, 72) + "...");
    }
    console.log(
      `Neo4j Aura schema and vector index initialized on database "${database || "default"}".`,
    );
  } finally {
    await session.close();
  }
} catch (err) {
  console.warn(
    "Neo4j Aura is not reachable yet (instance may still be provisioning):",
    err.message,
  );
  console.log(
    "TeamCheatSheet will use its local graph mirror until Neo4j Aura comes online, then sync automatically.",
  );
} finally {
  await driver.close();
}
