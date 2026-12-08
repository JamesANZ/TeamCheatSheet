/**
 * @title Audit event writer
 * @notice Persists one MCP call or Ask answer to Neo4j, and to Postgres only if Aura rejects the write.
 */
import crypto from "node:crypto";
import { withNeo4jSession } from "@/lib/neo4j/driver";
import type {
  AuditAuthMode,
  AuditCitation,
  AuditEvent,
  AuditFinishReason,
  AuditKind,
  WorkUser,
} from "@/lib/types";
import {
  AuditCardRef,
  AuditCitationDraft,
  auditScope,
} from "@/lib/audit/citations";
import { rememberAuditEvent } from "@/lib/audit/memory";
import { insertAuditEventFallback } from "@/lib/audit/postgres";
import {
  AUDIT_AGENT_MAX,
  AUDIT_ANSWER_MAX,
  AUDIT_QUESTION_MAX,
  clipText,
} from "@/lib/audit/text";

export interface RecordAuditInput {
  kind: AuditKind;
  actor?: Pick<WorkUser, "id" | "email" | "name" | "activeOrgId"> | null;
  authMode: AuditAuthMode;
  userAgent?: string | null;
  method?: string;
  toolName?: string;
  question?: string;
  answer?: string;
  modelId?: string;
  status: "ok" | "error";
  finishReason?: AuditFinishReason;
  durationMs?: number;
  errorMessage?: string;
  cards?: AuditCardRef[];
  citations?: AuditCitationDraft[];
}

function assignCitationIds(drafts: AuditCitationDraft[]): AuditCitation[] {
  return drafts.map((draft) => ({
    ...draft,
    id: `cite-${crypto.randomUUID().slice(0, 8)}`,
  }));
}

export function buildAuditEvent(input: RecordAuditInput): AuditEvent {
  const cards = input.cards || [];
  const scope = auditScope({
    actorOrgId: input.actor?.activeOrgId,
    cards,
  });
  return {
    id: `audit-${crypto.randomUUID().slice(0, 12)}`,
    kind: input.kind,
    createdAt: new Date().toISOString(),
    actorUserId: input.actor?.id,
    actorEmail: input.actor?.email,
    actorName: input.actor?.name,
    orgIds: scope.orgIds,
    cardIds: scope.cardIds,
    cardOwnerIds: scope.cardOwnerIds,
    cardTitles: scope.cardTitles,
    authMode: input.authMode,
    userAgent: clipText(input.userAgent, AUDIT_AGENT_MAX),
    method: input.method,
    toolName: input.toolName,
    question: clipText(input.question, AUDIT_QUESTION_MAX),
    answer: clipText(input.answer, AUDIT_ANSWER_MAX),
    modelId: input.modelId,
    status: input.status,
    finishReason: input.finishReason,
    durationMs:
      typeof input.durationMs === "number"
        ? Math.max(0, Math.round(input.durationMs))
        : undefined,
    errorMessage: clipText(input.errorMessage, 500),
    citations: assignCitationIds((input.citations || []).slice(0, 40)),
  };
}

export function mapFinishReason(reason?: string): AuditFinishReason {
  if (!reason) return "unknown";
  if (reason === "error") return "error";
  if (
    reason === "abort" ||
    reason === "aborted" ||
    reason === "cancelled" ||
    reason === "canceled"
  ) {
    return "aborted";
  }
  if (reason === "stop" || reason === "length" || reason === "tool-calls") {
    return "complete";
  }
  return "unknown";
}

async function writeEventToNeo4j(event: AuditEvent): Promise<boolean> {
  const wrote = await withNeo4jSession(async (session) => {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MERGE (e:AuditEvent {id: $id})
        SET e.kind = $kind,
            e.createdAt = $createdAt,
            e.actorUserId = $actorUserId,
            e.actorEmail = $actorEmail,
            e.actorName = $actorName,
            e.orgIds = $orgIds,
            e.cardIds = $cardIds,
            e.cardOwnerIds = $cardOwnerIds,
            e.cardTitles = $cardTitles,
            e.authMode = $authMode,
            e.userAgent = $userAgent,
            e.method = $method,
            e.toolName = $toolName,
            e.question = $question,
            e.answer = $answer,
            e.modelId = $modelId,
            e.status = $status,
            e.finishReason = $finishReason,
            e.durationMs = $durationMs,
            e.errorMessage = $errorMessage,
            e.citationsJson = $citationsJson
        WITH e
        OPTIONAL MATCH (e)-[oldCite:CITED]->(cite:AuditCitation)
        DETACH DELETE cite
        WITH DISTINCT e
        OPTIONAL MATCH (e)-[oldCard:USED_CARD]->()
        DELETE oldCard
        `,
        {
          id: event.id,
          kind: event.kind,
          createdAt: event.createdAt,
          actorUserId: event.actorUserId || "",
          actorEmail: event.actorEmail || "",
          actorName: event.actorName || "",
          orgIds: event.orgIds,
          cardIds: event.cardIds,
          cardOwnerIds: event.cardOwnerIds,
          cardTitles: event.cardTitles,
          authMode: event.authMode,
          userAgent: event.userAgent || "",
          method: event.method || "",
          toolName: event.toolName || "",
          question: event.question || "",
          answer: event.answer || "",
          modelId: event.modelId || "",
          status: event.status,
          finishReason: event.finishReason || "",
          durationMs: event.durationMs ?? -1,
          errorMessage: event.errorMessage || "",
          citationsJson: JSON.stringify(event.citations),
        },
      );

      if (event.actorUserId) {
        await tx.run(
          `
          MATCH (e:AuditEvent {id: $id})
          MATCH (u:User {id: $actorUserId})
          MERGE (u)-[:PERFORMED]->(e)
          `,
          { id: event.id, actorUserId: event.actorUserId },
        );
      }

      if (event.cardIds.length > 0) {
        await tx.run(
          `
          MATCH (e:AuditEvent {id: $id})
          UNWIND $cardIds AS cardId
          MATCH (c:Card {id: cardId})
          MERGE (e)-[:USED_CARD]->(c)
          `,
          { id: event.id, cardIds: event.cardIds },
        );
      }

      if (event.citations.length > 0) {
        await tx.run(
          `
          MATCH (e:AuditEvent {id: $id})
          UNWIND $citations AS cite
          MERGE (n:AuditCitation {id: cite.id})
          SET n.kind = cite.kind,
              n.label = cite.label,
              n.why = cite.why,
              n.cardId = cite.cardId,
              n.conceptId = cite.conceptId,
              n.score = cite.score,
              n.hop = cite.hop,
              n.status = cite.status,
              n.url = cite.url,
              n.toolKey = cite.toolKey,
              n.summary = cite.summary
          MERGE (e)-[:CITED]->(n)
          WITH n, cite
          OPTIONAL MATCH (c:Card {id: cite.cardId})
          FOREACH (ignore IN CASE WHEN c IS NULL THEN [] ELSE [c] END |
            MERGE (n)-[:FROM_CARD]->(ignore)
          )
          WITH n, cite
          OPTIONAL MATCH (concept:Concept {id: cite.conceptId})
          FOREACH (ignore IN CASE WHEN concept IS NULL THEN [] ELSE [concept] END |
            MERGE (n)-[:FROM_CONCEPT]->(ignore)
          )
          `,
          {
            id: event.id,
            citations: event.citations.map((cite) => ({
              id: cite.id,
              kind: cite.kind,
              label: cite.label,
              why: cite.why,
              cardId: cite.cardId || "",
              conceptId: cite.conceptId || "",
              score: cite.score ?? -1,
              hop: cite.hop ?? -1,
              status: cite.status || "",
              url: cite.url || "",
              toolKey: cite.toolKey || "",
              summary: cite.summary || "",
            })),
          },
        );
      }
    });
    return true;
  });
  return wrote === true;
}

/**
 * @notice Writes the event. Failures are swallowed so Ask and MCP still return.
 */
export async function recordAuditEvent(input: RecordAuditInput): Promise<void> {
  try {
    const event = buildAuditEvent(input);
    rememberAuditEvent(event);
    const stored = await writeEventToNeo4j(event);
    if (!stored) {
      await insertAuditEventFallback(event);
    }
  } catch (error) {
    console.error(
      "[audit] Could not record event:",
      error instanceof Error ? error.message : error,
    );
  }
}
