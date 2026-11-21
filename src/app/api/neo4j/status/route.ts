/**
 * @title Neo4j Aura Status & Sync API
 * @notice Reports Neo4j Aura connectivity and triggers full graph synchronization on demand.
 */
import { NextResponse } from "next/server";
import { checkNeo4jHealth } from "@/lib/neo4j/driver";
import { syncFullGraphToNeo4jAura } from "@/lib/neo4j/graph-repository";

/**
 * @notice Checks current Neo4j Aura connectivity status.
 * @return Health check JSON payload.
 */
export async function GET() {
  const status = await checkNeo4jHealth();
  return NextResponse.json(status);
}

/**
 * @notice Pushes all users, cards, embeddings, and invitations to Neo4j Aura.
 * @return Sync result summary.
 */
export async function POST() {
  const result = await syncFullGraphToNeo4jAura();
  return NextResponse.json(result);
}
