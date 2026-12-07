/**
 * @title Save the guided-intake knowledge card
 * @notice Writes the intake onto the profile and publishes a capability card tagged by department and source.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  createCapabilityCard,
  updateUserProfile,
} from "@/lib/neo4j/graph-repository";
import {
  type AnswerRecord,
  type RankedSource,
  buildKnowledgeCard,
  toCapabilityPayload,
} from "@/lib/onboarding/guided-intake";

export const maxDuration = 30;

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    departmentLabel?: string;
    answers?: AnswerRecord[];
    sources?: RankedSource[];
    shareWithOrg?: boolean;
    shareWithAi?: boolean;
  };

  const answers = Array.isArray(body.answers) ? body.answers : [];
  if (answers.length === 0 || !body.departmentLabel?.trim()) {
    return NextResponse.json(
      { error: "Finish the intake before saving a knowledge card." },
      { status: 400 },
    );
  }

  const sources = Array.isArray(body.sources) ? body.sources : [];
  const card = buildKnowledgeCard({
    departmentLabel: body.departmentLabel.trim(),
    ownerName: user.name || "This person",
    answers,
    sources,
  });

  const orgId = user.activeOrgId;
  const shareWithOrg = Boolean(body.shareWithOrg) && Boolean(orgId);
  const visibility = shareWithOrg ? "org_stub_requestable" : "private";
  const payload = toCapabilityPayload(card, visibility);
  const job = answers.find((answer) => answer.topic === "job");
  const ownership = answers.find((answer) => answer.topic === "ownership");
  const systems = answers.find((answer) => answer.topic === "systems");
  const dependents = answers.find((answer) => answer.topic === "dependents");

  await updateUserProfile({
    userId: user.id,
    department: card.department,
    role: (job?.text || card.department).replace(/\s+/g, " ").slice(0, 140),
    whatIOwn: [ownership?.text, systems?.text].filter(Boolean).join("\n\n"),
    askMeAbout: dependents?.text
      ? [dependents.text.replace(/\s+/g, " ").slice(0, 180)]
      : [],
    personalContextDocs: payload.referenceDocs.map((doc, index) => ({
      id: `intake-${index}`,
      title: doc.title,
      content: doc.content,
      docType: doc.docType,
      addedAt: new Date().toISOString(),
    })),
    preferredTools: payload.toolConnectors.map((tool, index) => ({
      id: `intake-tool-${index}`,
      toolKey: tool.toolKey,
      name: tool.name,
      resources: tool.resources,
      notes: tool.whyNeeded,
    })),
    onboardingCompleted: true,
  });

  const created = await createCapabilityCard({
    owner: user,
    personal: !shareWithOrg,
    orgId: shareWithOrg ? orgId : undefined,
    ...payload,
  });

  return NextResponse.json({
    card: created,
    knowledgeCard: card,
    shareWithOrg,
    shareWithAi: body.shareWithAi !== false,
    needsOrg: Boolean(body.shareWithOrg) && !orgId,
  });
}
