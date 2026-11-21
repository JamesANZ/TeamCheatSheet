/**
 * @title Capability Cards Collection API
 * @notice Returns the signed-in user's workspace overview and publishes newly created cards.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  createCapabilityCard,
  getWorkspaceOverviewForUser,
} from "@/lib/neo4j/graph-repository";
import {
  CardConcept,
  CardRule,
  CardToolConnector,
  Department,
  ExampleQuestion,
  ReferenceDoc,
} from "@/lib/types";

/**
 * @notice Returns owned cards, accepted shared cards, pending invitations, and safe requestable stubs.
 * @return Workspace overview JSON payload.
 */
export async function GET() {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const overview = getWorkspaceOverviewForUser(user.email, user.id);
  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      githubConnected: Boolean(user.githubToken),
      githubUsername: user.githubUsername || null,
      personalMcpToken: user.personalMcpToken,
    },
    ...overview,
  });
}

/**
 * @notice Publishes a human-reviewed Capability Card and indexes its concepts in Neo4j.
 * @param req Incoming JSON payload with card metadata, concepts, rules, questions, and connectors.
 * @return Newly created `CapabilityCard` JSON response.
 */
export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    title: string;
    department: Department;
    tagline: string;
    summary: string;
    outOfScope: string;
    visibility?: "private" | "org_stub_requestable";
    concepts: Array<Omit<CardConcept, "id" | "embedding">>;
    rules: Array<Omit<CardRule, "id">>;
    exampleQuestions: Array<Omit<ExampleQuestion, "id">>;
    toolConnectors: Array<Omit<CardToolConnector, "id">>;
    referenceDocs?: Array<Omit<ReferenceDoc, "id" | "addedAt">>;
  };

  if (!body.title?.trim()) {
    return NextResponse.json(
      { error: "Card title is required." },
      { status: 400 },
    );
  }

  const created = await createCapabilityCard({
    owner: user,
    title: body.title.trim(),
    department: body.department || user.department || "Custom",
    tagline: body.tagline?.trim() || "",
    summary: body.summary?.trim() || "",
    outOfScope:
      body.outOfScope?.trim() ||
      `Contact ${user.name} (${user.email}) directly for formal sign-offs or policy exceptions.`,
    visibility: body.visibility || "private",
    concepts: body.concepts || [],
    rules: body.rules || [],
    exampleQuestions: body.exampleQuestions || [],
    toolConnectors: body.toolConnectors || [],
    referenceDocs: body.referenceDocs || [],
  });

  return NextResponse.json({ card: created }, { status: 201 });
}
