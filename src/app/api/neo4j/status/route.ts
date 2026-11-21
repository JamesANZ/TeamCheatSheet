import { NextResponse } from "next/server";
import { checkNeo4jHealth } from "@/lib/neo4j/driver";
import { syncFullGraphToNeo4jAura } from "@/lib/neo4j/graph-repository";

export async function GET() {
  const status = await checkNeo4jHealth();
  return NextResponse.json(status);
}

export async function POST() {
  const result = await syncFullGraphToNeo4jAura();
  return NextResponse.json(result);
}
