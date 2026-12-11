/**
 * @title Audit event reader
 * @notice Lists and loads Activity logs the viewer is allowed to see.
 */
import neo4j from "neo4j-driver";
import { withNeo4jSession } from "@/lib/neo4j/driver";
import {
  ensureGraphHydrated,
  listOrganizationsForUser,
} from "@/lib/neo4j/graph-repository";
import type {
  AuditCitation,
  AuditEvent,
  AuditKind,
  WorkUser,
} from "@/lib/types";
import { AuditViewer, canViewAuditEvent } from "@/lib/audit/access";
import { getMemoryAuditEvent, listMemoryAuditEvents } from "@/lib/audit/memory";
import {
  getAuditEventFallback,
  listAuditEventFallbacks,
} from "@/lib/audit/postgres";

export interface AuditListFilters {
  kind?: AuditKind;
  cardId?: string;
  limit?: number;
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === "string" && item.length > 0,
  );
}

function eventFromNode(props: Record<string, unknown>): AuditEvent | null {
  const id = asString(props.id);
  const kind = asString(props.kind);
  if (
    !id ||
    (kind !== "ask" &&
      kind !== "public_ask" &&
      kind !== "mcp" &&
      kind !== "self_test")
  ) {
    return null;
  }
  let citations: AuditCitation[] = [];
  try {
    const parsed = JSON.parse(String(props.citationsJson || "[]"));
    if (Array.isArray(parsed)) citations = parsed as AuditCitation[];
  } catch {
    citations = [];
  }
  const duration = Number(props.durationMs);
  return {
    id,
    kind,
    createdAt: asString(props.createdAt) || new Date(0).toISOString(),
    actorUserId: asString(props.actorUserId),
    actorEmail: asString(props.actorEmail),
    actorName: asString(props.actorName),
    orgIds: asStringList(props.orgIds),
    cardIds: asStringList(props.cardIds),
    cardOwnerIds: asStringList(props.cardOwnerIds),
    cardTitles: asStringList(props.cardTitles),
    authMode:
      props.authMode === "oauth" ||
      props.authMode === "personal_token" ||
      props.authMode === "anonymous"
        ? props.authMode
        : "session",
    userAgent: asString(props.userAgent),
    method: asString(props.method),
    toolName: asString(props.toolName),
    question: asString(props.question),
    answer: asString(props.answer),
    modelId: asString(props.modelId),
    status: props.status === "error" ? "error" : "ok",
    finishReason:
      props.finishReason === "complete" ||
      props.finishReason === "aborted" ||
      props.finishReason === "error" ||
      props.finishReason === "unknown"
        ? props.finishReason
        : undefined,
    durationMs:
      Number.isFinite(duration) && duration >= 0 ? duration : undefined,
    errorMessage: asString(props.errorMessage),
    citations,
  };
}

async function listNeo4jAuditEvents(
  viewer: AuditViewer,
  limit: number,
): Promise<AuditEvent[]> {
  const rows = await withNeo4jSession(async (session) => {
    const res = await session.run(
      `
      MATCH (e:AuditEvent)
      WHERE e.actorUserId = $userId
         OR $userId IN coalesce(e.cardOwnerIds, [])
         OR any(orgId IN coalesce(e.orgIds, []) WHERE orgId IN $adminOrgIds)
      RETURN e
      ORDER BY e.createdAt DESC
      LIMIT $limit
      `,
      {
        userId: viewer.userId,
        adminOrgIds: viewer.adminOrgIds,
        limit: neo4j.int(limit),
      },
    );
    return res.records.map((record) => record.get("e").properties);
  });
  if (!rows) return [];
  return rows
    .map((props) => eventFromNode(props as Record<string, unknown>))
    .filter((event): event is AuditEvent => Boolean(event));
}

async function getNeo4jAuditEvent(id: string): Promise<AuditEvent | null> {
  const row = await withNeo4jSession(async (session) => {
    const res = await session.run(
      `MATCH (e:AuditEvent {id: $id}) RETURN e LIMIT 1`,
      { id },
    );
    return res.records[0]?.get("e").properties ?? null;
  });
  if (!row) return null;
  return eventFromNode(row as Record<string, unknown>);
}

export async function viewerFromUser(user: WorkUser): Promise<AuditViewer> {
  await ensureGraphHydrated();
  const adminOrgIds = listOrganizationsForUser(user.id, user.email)
    .filter((org) =>
      org.members.some(
        (member) =>
          (member.userId === user.id ||
            member.email.toLowerCase() === user.email.toLowerCase()) &&
          (member.orgRole === "owner" || member.orgRole === "admin"),
      ),
    )
    .map((org) => org.id);
  return { userId: user.id, adminOrgIds };
}

function mergeEvents(groups: AuditEvent[][]): AuditEvent[] {
  const byId = new Map<string, AuditEvent>();
  for (const group of groups) {
    for (const event of group) {
      if (!byId.has(event.id)) byId.set(event.id, event);
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : -1,
  );
}

function applyFilters(
  events: AuditEvent[],
  filters: AuditListFilters,
): AuditEvent[] {
  return events.filter((event) => {
    if (filters.kind && event.kind !== filters.kind) return false;
    if (filters.cardId && !event.cardIds.includes(filters.cardId)) return false;
    return true;
  });
}

export async function listVisibleAuditEvents(
  user: WorkUser,
  filters: AuditListFilters = {},
): Promise<AuditEvent[]> {
  const viewer = await viewerFromUser(user);
  const limit = Math.min(Math.max(filters.limit || 80, 1), 100);
  const [neo, fallback] = await Promise.all([
    listNeo4jAuditEvents(viewer, limit),
    listAuditEventFallbacks(limit),
  ]);
  const visible = mergeEvents([listMemoryAuditEvents(), neo, fallback]).filter(
    (event) => canViewAuditEvent(event, viewer),
  );
  return applyFilters(visible, filters).slice(0, limit);
}

export async function getVisibleAuditEvent(
  user: WorkUser,
  id: string,
): Promise<AuditEvent | null> {
  const viewer = await viewerFromUser(user);
  const event =
    getMemoryAuditEvent(id) ||
    (await getNeo4jAuditEvent(id)) ||
    (await getAuditEventFallback(id));
  if (!event || !canViewAuditEvent(event, viewer)) return null;
  return event;
}
