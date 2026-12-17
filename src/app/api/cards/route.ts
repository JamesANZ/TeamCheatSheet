/**
 * @title Capability Cards Collection API
 * @notice Returns the signed-in user's workspace overview and publishes newly created cards.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { withoutMcpSecrets } from "@/lib/cards/mcp-config";
import {
  createCapabilityCard,
  ensureGraphHydrated,
  getWorkspaceOverviewForUser,
  listOrganizationsForUser,
  listTeamsForOrganization,
  toPublicUserProfile,
} from "@/lib/neo4j/graph-repository";
import {
  CardBookmark,
  CardConcept,
  CardRule,
  CardSkill,
  CardSystemPrompt,
  CardToolConnector,
  CardVisibility,
  Department,
  ExampleQuestion,
  ReferenceDoc,
} from "@/lib/types";

export async function GET() {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureGraphHydrated(true);
  const overview = getWorkspaceOverviewForUser(user.email, user.id);
  return NextResponse.json({
    user: toPublicUserProfile(user),
    ...overview,
    sharedCards: overview.sharedCards.map((item) => ({
      ...item,
      card: withoutMcpSecrets(item.card),
    })),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    title: string;
    personal?: boolean;
    orgId?: string;
    teamId?: string;
    department: Department;
    tagline: string;
    summary: string;
    outOfScope: string;
    visibility?: CardVisibility;
    concepts: Array<Omit<CardConcept, "id" | "embedding">>;
    rules: Array<Omit<CardRule, "id">>;
    exampleQuestions: Array<Omit<ExampleQuestion, "id">>;
    toolConnectors: Array<Omit<CardToolConnector, "id">>;
    bookmarks?: Array<Omit<CardBookmark, "id">>;
    skills?: Array<Omit<CardSkill, "id">>;
    systemPrompts?: Array<Omit<CardSystemPrompt, "id">>;
    referenceDocs?: Array<Omit<ReferenceDoc, "id" | "addedAt">>;
  };

  if (!body.title?.trim()) {
    return NextResponse.json(
      { error: "Card title is required." },
      { status: 400 },
    );
  }

  const visibility: CardVisibility = body.visibility || "private";
  if (
    !(
      ["private", "org_stub_requestable", "public"] as CardVisibility[]
    ).includes(visibility)
  ) {
    return NextResponse.json(
      { error: "Invalid visibility value." },
      { status: 400 },
    );
  }

  await ensureGraphHydrated(true);

  const personal = body.personal === true;
  let orgId = personal ? undefined : body.orgId?.trim() || undefined;
  const teamId = personal ? undefined : body.teamId?.trim() || undefined;

  if (personal && visibility === "org_stub_requestable") {
    return NextResponse.json(
      {
        error:
          "A personal card cannot be org discoverable. Choose an organisation, or keep it private or public.",
      },
      { status: 400 },
    );
  }

  if (!personal && (orgId || teamId)) {
    const orgs = listOrganizationsForUser(user.id, user.email);
    if (teamId && !orgId) {
      orgId = orgs.find((org) =>
        listTeamsForOrganization(org.id).some((team) => team.id === teamId),
      )?.id;
    }
    if (!orgId || !orgs.some((org) => org.id === orgId)) {
      return NextResponse.json(
        {
          error:
            "Choose an organisation you belong to, or make this a personal card.",
        },
        { status: 403 },
      );
    }
    if (teamId) {
      const team = listTeamsForOrganization(orgId).find(
        (item) => item.id === teamId,
      );
      if (!team) {
        return NextResponse.json(
          { error: "That team is not part of the selected organisation." },
          { status: 400 },
        );
      }
    }
  }

  const created = await createCapabilityCard({
    owner: user,
    personal,
    orgId,
    teamId,
    title: body.title.trim(),
    department: body.department || user.department || "Operations",
    tagline: body.tagline?.trim() || "",
    summary: body.summary?.trim() || "",
    outOfScope:
      body.outOfScope?.trim() ||
      `Contact ${user.name} (${user.email}) directly for formal sign-offs or policy exceptions.`,
    visibility,
    concepts: body.concepts || [],
    rules: body.rules || [],
    exampleQuestions: body.exampleQuestions || [],
    toolConnectors: body.toolConnectors || [],
    bookmarks: body.bookmarks || [],
    skills: body.skills || [],
    systemPrompts: body.systemPrompts || [],
    referenceDocs: body.referenceDocs || [],
  });

  return NextResponse.json({ card: created }, { status: 201 });
}
