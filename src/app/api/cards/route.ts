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
      `Reach out directly to ${user.name} (${user.email}) for formal sign-offs or sensitive exceptions.`,
    visibility: body.visibility || "private",
    concepts: body.concepts || [],
    rules: body.rules || [],
    exampleQuestions: body.exampleQuestions || [],
    toolConnectors: body.toolConnectors || [],
    referenceDocs: body.referenceDocs || [],
  });

  return NextResponse.json({ card: created }, { status: 201 });
}
