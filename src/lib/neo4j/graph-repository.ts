/**
 * @title Neo4j Capability Card Graph Repository
 * @notice Persists users, cards, invitations, versions, and 1536-dim concept embeddings in Neo4j Aura.
 * @dev Maintains a resilient local/serverless state mirror so queries stay fast and offline-safe.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  AccessRequestItem,
  CapabilityCard,
  CardConcept,
  CardInvitation,
  CardRule,
  CardToolConnector,
  CardVersion,
  Department,
  ExampleQuestion,
  GraphContextPacket,
  ReferenceDoc,
  UpdateSuggestion,
  WorkAIPlatform,
  WorkUser,
} from "@/lib/types";
import {
  SEED_ACCESS_REQUESTS,
  SEED_CARDS,
  SEED_INVITATIONS,
  SEED_SUGGESTIONS,
  SEED_USERS,
  SEED_VERSIONS,
} from "@/lib/neo4j/seed-data";
import { checkNeo4jHealth, withNeo4jSession } from "@/lib/neo4j/driver";
import { cosineSim, embedText, embedTexts } from "@/lib/ai/models";

interface PersistedGraphState {
  users: WorkUser[];
  cards: CapabilityCard[];
  invitations: CardInvitation[];
  versions: CardVersion[];
  suggestions: UpdateSuggestion[];
  accessRequests: AccessRequestItem[];
  syncedToAuraAt?: string;
}

const DATA_DIR = process.env.VERCEL
  ? "/tmp/teamcheatsheet-data"
  : path.join(process.cwd(), ".data");
const STATE_FILE = path.join(DATA_DIR, "local-graph.json");

declare global {
  // eslint-disable-next-line no-var
  var __teamCheatSheetGraphCache: PersistedGraphState | undefined;
}

/**
 * @notice Loads graph state from memory cache, disk mirror, or initial seed data.
 * @return Hydrated `PersistedGraphState` instance.
 */
function loadGraphState(): PersistedGraphState {
  if (global.__teamCheatSheetGraphCache) {
    return global.__teamCheatSheetGraphCache;
  }

  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, "utf8");
      const parsed = JSON.parse(raw) as PersistedGraphState;
      global.__teamCheatSheetGraphCache = parsed;
      return parsed;
    }
  } catch {
    // Re-initialize cleanly from seed if corrupted
  }

  const initial: PersistedGraphState = {
    users: structuredClone(SEED_USERS),
    cards: structuredClone(SEED_CARDS),
    invitations: structuredClone(SEED_INVITATIONS),
    versions: structuredClone(SEED_VERSIONS),
    suggestions: structuredClone(SEED_SUGGESTIONS),
    accessRequests: structuredClone(SEED_ACCESS_REQUESTS),
  };

  saveGraphState(initial);
  return initial;
}

/**
 * @notice Persists updated graph state to memory and disk mirror when writable.
 * @param state Updated `PersistedGraphState`.
 */
function saveGraphState(state: PersistedGraphState): void {
  global.__teamCheatSheetGraphCache = state;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // Ignore read-only serverless fs errors if deployed without local disk
  }
}

/**
 * @notice Converts a human-readable title into a URL-safe slug.
 * @param value Raw card title.
 * @return Lowercase hyphenated slug.
 */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 64);
}

/**
 * @notice Writes a Capability Card and all linked Concepts, Rules, Questions, and Connectors to Neo4j.
 * @param card Capability Card to upsert into Neo4j Aura.
 */
async function syncCardToNeo4j(card: CapabilityCard): Promise<void> {
  await withNeo4jSession(async (session) => {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MERGE (owner:User {id: $ownerId})
        ON CREATE SET owner.email = $ownerEmail, owner.name = $ownerName, owner.role = $ownerRole
        MERGE (c:Card {id: $id})
        SET c.slug = $slug,
            c.title = $title,
            c.department = $department,
            c.tagline = $tagline,
            c.summary = $summary,
            c.outOfScope = $outOfScope,
            c.ownerId = $ownerId,
            c.ownerName = $ownerName,
            c.ownerEmail = $ownerEmail,
            c.ownerRole = $ownerRole,
            c.visibility = $visibility,
            c.status = $status,
            c.version = $version,
            c.createdAt = $createdAt,
            c.updatedAt = $updatedAt
        MERGE (owner)-[:OWNS]->(c)
        WITH c
        OPTIONAL MATCH (c)-[oldRel:COVERS|HAS_RULE|HAS_QUESTION|USES_TOOL|HAS_DOC]->(oldNode)
        DETACH DELETE oldNode
        `,
        {
          id: card.id,
          slug: card.slug,
          title: card.title,
          department: card.department,
          tagline: card.tagline,
          summary: card.summary,
          outOfScope: card.outOfScope,
          ownerId: card.ownerId,
          ownerName: card.ownerName,
          ownerEmail: card.ownerEmail.toLowerCase(),
          ownerRole: card.ownerRole,
          visibility: card.visibility,
          status: card.status,
          version: card.version,
          createdAt: card.createdAt,
          updatedAt: card.updatedAt,
        },
      );

      for (const concept of card.concepts) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          MERGE (n:Concept {id: $id})
          SET n.cardId = $cardId,
              n.name = $name,
              n.nameLower = toLower($name),
              n.summary = $summary,
              n.details = $details,
              n.relatedConceptNames = $relatedConceptNames,
              n.embedding = CASE WHEN $embedding IS NOT NULL THEN $embedding ELSE n.embedding END
          MERGE (c)-[:COVERS]->(n)
          `,
          {
            cardId: card.id,
            id: concept.id,
            name: concept.name,
            summary: concept.summary,
            details: concept.details,
            relatedConceptNames: concept.relatedConceptNames,
            embedding: concept.embedding ?? null,
          },
        );
      }

      for (const concept of card.concepts) {
        for (const relName of concept.relatedConceptNames) {
          await tx.run(
            `
            MATCH (a:Concept {id: $fromId})
            MATCH (b:Concept)
            WHERE b.nameLower = toLower($relName) AND a.id <> b.id
            MERGE (a)-[:RELATES_TO]->(b)
            `,
            { fromId: concept.id, relName },
          );
        }
      }

      // Cross-card shared concept links (e.g. "Banking Partner Onboarding" across Eng, Legal, BD)
      await tx.run(
        `
        MATCH (c:Card {id: $cardId})-[:COVERS]->(a:Concept)
        MATCH (other:Card)-[:COVERS]->(b:Concept)
        WHERE other.id <> c.id AND a.nameLower = b.nameLower
        MERGE (a)-[:RELATES_TO]->(b)
        MERGE (b)-[:RELATES_TO]->(a)
        `,
        { cardId: card.id },
      );

      for (const rule of card.rules) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          MERGE (r:Rule {id: $id})
          SET r.cardId = $cardId,
              r.title = $title,
              r.instruction = $instruction,
              r.authoritySource = $authoritySource,
              r.conceptNames = $conceptNames
          MERGE (c)-[:HAS_RULE]->(r)
          WITH c, r
          UNWIND $conceptNames AS cName
          OPTIONAL MATCH (c)-[:COVERS]->(n:Concept)
          WHERE n.nameLower = toLower(cName)
          FOREACH (_ IN CASE WHEN n IS NOT NULL THEN [1] ELSE [] END |
            MERGE (n)-[:GOVERNED_BY]->(r)
          )
          `,
          {
            cardId: card.id,
            id: rule.id,
            title: rule.title,
            instruction: rule.instruction,
            authoritySource: rule.authoritySource ?? "",
            conceptNames: rule.conceptNames,
          },
        );
      }

      for (const eq of card.exampleQuestions) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          MERGE (q:ExampleQuestion {id: $id})
          SET q.cardId = $cardId,
              q.question = $question,
              q.whyItMatters = $whyItMatters,
              q.investigationHint = $investigationHint,
              q.conceptNames = $conceptNames
          MERGE (c)-[:HAS_QUESTION]->(q)
          `,
          {
            cardId: card.id,
            id: eq.id,
            question: eq.question,
            whyItMatters: eq.whyItMatters,
            investigationHint: eq.investigationHint,
            conceptNames: eq.conceptNames,
          },
        );
      }

      for (const conn of card.toolConnectors) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          MERGE (t:ToolConnector {id: $id})
          SET t.cardId = $cardId,
              t.toolKey = $toolKey,
              t.name = $name,
              t.requirement = $requirement,
              t.resources = $resources,
              t.whyNeeded = $whyNeeded,
              t.accessContactEmail = $accessContactEmail
          MERGE (c)-[:USES_TOOL]->(t)
          `,
          {
            cardId: card.id,
            id: conn.id,
            toolKey: conn.toolKey,
            name: conn.name,
            requirement: conn.requirement,
            resources: conn.resources,
            whyNeeded: conn.whyNeeded,
            accessContactEmail: conn.accessContactEmail ?? card.ownerEmail,
          },
        );
      }
    });
  });
}

/**
 * @notice Writes an invitation node and `INVITED_TO` access edge into Neo4j Aura.
 * @param inv Invitation record to sync.
 */
async function syncInvitationToNeo4j(inv: CardInvitation): Promise<void> {
  await withNeo4jSession(async (session) => {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MATCH (c:Card {id: $cardId})
        MERGE (i:Invitation {id: $id})
        SET i.token = $token,
            i.cardId = $cardId,
            i.invitedEmail = toLower($invitedEmail),
            i.invitedName = $invitedName,
            i.invitedByUserId = $invitedByUserId,
            i.invitedByName = $invitedByName,
            i.status = $status,
            i.selectedPlatform = $selectedPlatform,
            i.completedConnectorIds = $completedConnectorIds,
            i.missingAccessConnectorIds = $missingAccessConnectorIds,
            i.activated = $activated,
            i.createdAt = $createdAt,
            i.acceptedAt = $acceptedAt,
            i.revokedAt = $revokedAt
        MERGE (i)-[:FOR_CARD]->(c)
        WITH i, c
        OPTIONAL MATCH (u:User {email: toLower($invitedEmail)})
        FOREACH (_ IN CASE WHEN u IS NOT NULL AND $status = 'accepted' THEN [1] ELSE [] END |
          MERGE (u)-[:INVITED_TO]->(c)
          MERGE (u)-[:HAS_INVITATION]->(i)
        )
        `,
        {
          id: inv.id,
          token: inv.token,
          cardId: inv.cardId,
          invitedEmail: inv.invitedEmail.toLowerCase(),
          invitedName: inv.invitedName ?? "",
          invitedByUserId: inv.invitedByUserId,
          invitedByName: inv.invitedByName,
          status: inv.status,
          selectedPlatform: inv.selectedPlatform,
          completedConnectorIds: inv.completedConnectorIds,
          missingAccessConnectorIds: inv.missingAccessConnectorIds,
          activated: inv.activated,
          createdAt: inv.createdAt,
          acceptedAt: inv.acceptedAt ?? "",
          revokedAt: inv.revokedAt ?? "",
        },
      );
    });
  });
}

/**
 * @notice Syncs all users, Capability Cards, concept embeddings, and invitations to Neo4j Aura.
 * @return Connectivity status and counts of synced cards and invitations.
 */
export async function syncFullGraphToNeo4jAura(): Promise<{
  online: boolean;
  syncedCards: number;
  syncedInvitations: number;
  lastError?: string;
}> {
  const health = await checkNeo4jHealth(true);
  if (!health.online) {
    return {
      online: false,
      syncedCards: 0,
      syncedInvitations: 0,
      lastError: health.lastError,
    };
  }

  const state = loadGraphState();

  // Ensure all concepts have embeddings computed before syncing
  let embeddingsUpdated = false;
  for (const card of state.cards) {
    const missing = card.concepts.filter(
      (c) => !c.embedding || c.embedding.length === 0,
    );
    if (missing.length > 0) {
      const vectors = await embedTexts(
        missing.map(
          (c) =>
            `${card.department} | ${card.title} | ${c.name}: ${c.summary} ${c.details}`,
        ),
      );
      missing.forEach((c, idx) => {
        c.embedding = vectors[idx];
      });
      embeddingsUpdated = true;
    }
  }
  if (embeddingsUpdated) {
    saveGraphState(state);
  }

  await withNeo4jSession(async (session) => {
    for (const user of state.users) {
      await session.run(
        `
        MERGE (u:User {id: $id})
        SET u.email = toLower($email),
            u.name = $name,
            u.role = $role,
            u.department = $department,
            u.createdAt = $createdAt
        `,
        {
          id: user.id,
          email: user.email.toLowerCase(),
          name: user.name,
          role: user.role,
          department: user.department,
          createdAt: user.createdAt,
        },
      );
    }
  });

  for (const card of state.cards) {
    await syncCardToNeo4j(card);
  }
  for (const inv of state.invitations) {
    await syncInvitationToNeo4j(inv);
  }

  state.syncedToAuraAt = new Date().toISOString();
  saveGraphState(state);

  return {
    online: true,
    syncedCards: state.cards.length,
    syncedInvitations: state.invitations.length,
  };
}

// ============================================================================
// Users & Auth Helpers
// ============================================================================

/**
 * @notice Creates or updates a workplace user and syncs the node to Neo4j.
 * @param input User identity fields and optional GitHub OAuth credentials.
 * @return Upserted `WorkUser` record.
 */
export async function upsertWorkUser(input: {
  email: string;
  name?: string;
  role?: string;
  department?: Department;
  image?: string;
  githubToken?: string;
  githubUsername?: string;
}): Promise<WorkUser> {
  const state = loadGraphState();
  const normalizedEmail = input.email.trim().toLowerCase();
  let user = state.users.find((u) => u.email.toLowerCase() === normalizedEmail);

  if (!user) {
    user = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      email: normalizedEmail,
      name:
        input.name?.trim() ||
        normalizedEmail.split("@")[0].replace(/[._-]/g, " "),
      role: input.role?.trim() || "Team Member",
      department: input.department || "Custom",
      image: input.image,
      githubToken: input.githubToken,
      githubUsername: input.githubUsername,
      personalMcpToken: `tcs_mcp_${crypto.randomBytes(12).toString("hex")}`,
      createdAt: new Date().toISOString(),
    };
    state.users.push(user);
  } else {
    if (input.name?.trim()) user.name = input.name.trim();
    if (input.role?.trim()) user.role = input.role.trim();
    if (input.department) user.department = input.department;
    if (input.image) user.image = input.image;
    if (input.githubToken !== undefined) user.githubToken = input.githubToken;
    if (input.githubUsername !== undefined)
      user.githubUsername = input.githubUsername;
    if (!user.personalMcpToken) {
      user.personalMcpToken = `tcs_mcp_${crypto.randomBytes(12).toString("hex")}`;
    }
  }

  saveGraphState(state);

  await withNeo4jSession(async (session) => {
    await session.run(
      `
      MERGE (u:User {id: $id})
      SET u.email = $email,
          u.name = $name,
          u.role = $role,
          u.department = $department,
          u.githubUsername = $githubUsername,
          u.createdAt = $createdAt
      `,
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        department: user.department,
        githubUsername: user.githubUsername ?? "",
        createdAt: user.createdAt,
      },
    );
  });

  return user;
}

/**
 * @notice Looks up a user by case-insensitive email address.
 * @param email Employee email address.
 * @return Matching `WorkUser` or `undefined`.
 */
export function getUserByEmail(email: string): WorkUser | undefined {
  const state = loadGraphState();
  return state.users.find(
    (u) => u.email.toLowerCase() === email.trim().toLowerCase(),
  );
}

/**
 * @notice Resolves a user from their personal remote MCP bearer token.
 * @param token Personal MCP token (`tcs_mcp_*`).
 * @return Matching `WorkUser` or `undefined`.
 */
export function getUserByMcpToken(token: string): WorkUser | undefined {
  const state = loadGraphState();
  return state.users.find((u) => u.personalMcpToken === token.trim());
}

/**
 * @notice Lists non-sensitive user profiles for quick demo persona switching.
 * @return Array of public user profile summaries.
 */
export function listDemoUsers(): Array<
  Pick<WorkUser, "id" | "name" | "email" | "role" | "department">
> {
  const state = loadGraphState();
  return state.users.map(({ id, name, email, role, department }) => ({
    id,
    name,
    email,
    role,
    department,
  }));
}

// ============================================================================
// Cards, Invitations & Strict Graph Access Control
// ============================================================================

/**
 * @notice Evaluates whether a user owns or holds an accepted invitation to a Capability Card.
 * @param cardId Card ID or slug.
 * @param userEmail Signed-in user email.
 * @param userId Optional signed-in user ID.
 * @return Card record and resolved authorization flags.
 */
export function getCardAccessForUser(
  cardId: string,
  userEmail: string,
  userId?: string,
): {
  card?: CapabilityCard;
  allowed: boolean;
  isOwner: boolean;
  invitation?: CardInvitation;
} {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === cardId || c.slug === cardId);
  if (!card) return { allowed: false, isOwner: false };

  const normEmail = userEmail.trim().toLowerCase();
  const isOwner =
    (Boolean(userId) && card.ownerId === userId) ||
    card.ownerEmail.toLowerCase() === normEmail;

  const invitation = state.invitations.find(
    (inv) =>
      inv.cardId === card.id &&
      inv.invitedEmail.toLowerCase() === normEmail &&
      inv.status !== "revoked",
  );

  const allowed = isOwner || invitation?.status === "accepted";
  return { card, allowed, isOwner, invitation };
}

/**
 * @notice Builds the dashboard view of owned cards, shared cards, pending invites, and stubs.
 * @param userEmail Signed-in user email.
 * @param userId Optional signed-in user ID.
 * @return Categorized workspace overview for the user.
 */
export function getWorkspaceOverviewForUser(
  userEmail: string,
  userId?: string,
) {
  const state = loadGraphState();
  const normEmail = userEmail.trim().toLowerCase();

  const ownedCards = state.cards.filter(
    (c) =>
      (Boolean(userId) && c.ownerId === userId) ||
      c.ownerEmail.toLowerCase() === normEmail,
  );

  const acceptedInvitations = state.invitations.filter(
    (inv) =>
      inv.invitedEmail.toLowerCase() === normEmail && inv.status === "accepted",
  );

  const pendingInvitations = state.invitations.filter(
    (inv) =>
      inv.invitedEmail.toLowerCase() === normEmail && inv.status === "pending",
  );

  const sharedCards = acceptedInvitations
    .map((inv) => {
      const card = state.cards.find((c) => c.id === inv.cardId);
      if (!card) return null;
      if (ownedCards.some((o) => o.id === card.id)) return null;
      return { card, invitation: inv };
    })
    .filter(
      (item): item is { card: CapabilityCard; invitation: CardInvitation } =>
        item !== null,
    );

  const accessibleIds = new Set([
    ...ownedCards.map((c) => c.id),
    ...sharedCards.map((s) => s.card.id),
    ...pendingInvitations.map((p) => p.cardId),
  ]);

  const discoverableStubs = state.cards
    .filter(
      (c) =>
        c.visibility === "org_stub_requestable" &&
        c.status === "published" &&
        !accessibleIds.has(c.id),
    )
    .map((c) => ({
      id: c.id,
      title: c.title,
      department: c.department,
      tagline: c.tagline,
      ownerName: c.ownerName,
      ownerEmail: c.ownerEmail,
    }));

  const pendingSuggestionCount = state.suggestions.filter(
    (s) => s.status === "pending" && ownedCards.some((o) => o.id === s.cardId),
  ).length;

  const openAccessRequests = state.accessRequests.filter(
    (r) => r.status === "open" && ownedCards.some((o) => o.id === r.cardId),
  );

  return {
    ownedCards,
    sharedCards,
    pendingInvitations,
    discoverableStubs,
    pendingSuggestionCount,
    openAccessRequests,
  };
}

/**
 * @notice Lists all Capability Cards the user is currently authorized to query.
 * @param userEmail Signed-in user email.
 * @param userId Optional signed-in user ID.
 * @return Authorized `CapabilityCard` list.
 */
export function getAuthorizedCardsForUser(
  userEmail: string,
  userId?: string,
): CapabilityCard[] {
  const overview = getWorkspaceOverviewForUser(userEmail, userId);
  return [...overview.ownedCards, ...overview.sharedCards.map((s) => s.card)];
}

/**
 * @notice Creates a new Capability Card, computes concept embeddings, records v1, and syncs Neo4j.
 * @param input Card metadata, extracted concepts, rules, questions, connectors, and docs.
 * @return Newly published `CapabilityCard`.
 */
export async function createCapabilityCard(input: {
  owner: WorkUser;
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  visibility: "private" | "org_stub_requestable";
  concepts: Array<Omit<CardConcept, "id" | "embedding">>;
  rules: Array<Omit<CardRule, "id">>;
  exampleQuestions: Array<Omit<ExampleQuestion, "id">>;
  toolConnectors: Array<Omit<CardToolConnector, "id">>;
  referenceDocs: Array<Omit<ReferenceDoc, "id" | "addedAt">>;
}): Promise<CapabilityCard> {
  const state = loadGraphState();
  const now = new Date().toISOString();
  const id = `card-${crypto.randomUUID().slice(0, 8)}`;

  const conceptTexts = input.concepts.map(
    (c) =>
      `${input.department} | ${input.title} | ${c.name}: ${c.summary} ${c.details}`,
  );
  const embeddings = await embedTexts(conceptTexts);

  const concepts: CardConcept[] = input.concepts.map((c, idx) => ({
    id: `concept-${crypto.randomUUID().slice(0, 8)}`,
    name: c.name,
    summary: c.summary,
    details: c.details,
    relatedConceptNames: c.relatedConceptNames || [],
    embedding: embeddings[idx],
  }));

  const rules: CardRule[] = input.rules.map((r) => ({
    id: `rule-${crypto.randomUUID().slice(0, 8)}`,
    title: r.title,
    instruction: r.instruction,
    authoritySource: r.authoritySource,
    conceptNames: r.conceptNames || [],
  }));

  const exampleQuestions: ExampleQuestion[] = input.exampleQuestions.map(
    (q) => ({
      id: `eq-${crypto.randomUUID().slice(0, 8)}`,
      question: q.question,
      whyItMatters: q.whyItMatters,
      investigationHint: q.investigationHint,
      conceptNames: q.conceptNames || [],
    }),
  );

  const toolConnectors: CardToolConnector[] = input.toolConnectors.map((t) => ({
    id: `conn-${crypto.randomUUID().slice(0, 8)}`,
    toolKey: t.toolKey,
    name: t.name,
    requirement: t.requirement,
    resources: t.resources,
    whyNeeded: t.whyNeeded,
    accessContactEmail: t.accessContactEmail || input.owner.email,
  }));

  const referenceDocs: ReferenceDoc[] = input.referenceDocs.map((d) => ({
    id: `doc-${crypto.randomUUID().slice(0, 8)}`,
    title: d.title,
    content: d.content,
    docType: d.docType,
    addedAt: now,
  }));

  const card: CapabilityCard = {
    id,
    slug: `${slugify(input.title)}-${id.slice(-4)}`,
    title: input.title,
    department: input.department,
    tagline: input.tagline,
    summary: input.summary,
    outOfScope: input.outOfScope,
    ownerId: input.owner.id,
    ownerName: input.owner.name,
    ownerEmail: input.owner.email,
    ownerRole: input.owner.role,
    visibility: input.visibility,
    status: "published",
    version: 1,
    concepts,
    rules,
    exampleQuestions,
    toolConnectors,
    referenceDocs,
    createdAt: now,
    updatedAt: now,
  };

  state.cards.unshift(card);
  state.versions.unshift({
    id: `ver-${crypto.randomUUID().slice(0, 8)}`,
    cardId: card.id,
    version: 1,
    changeSummary: "Initial published Capability Card from AI interview.",
    authorName: input.owner.name,
    snapshot: {
      title: card.title,
      summary: card.summary,
      conceptsCount: card.concepts.length,
      rulesCount: card.rules.length,
      connectorsCount: card.toolConnectors.length,
      concepts: structuredClone(card.concepts),
      rules: structuredClone(card.rules),
      exampleQuestions: structuredClone(card.exampleQuestions),
      toolConnectors: structuredClone(card.toolConnectors),
    },
    createdAt: now,
  });

  saveGraphState(state);
  await syncCardToNeo4j(card);

  return card;
}

/**
 * @notice Updates an existing Capability Card, increments its version, and re-embeds modified concepts.
 * @param input Card ID, owner user, change summary, and partial field patch.
 * @return Updated `CapabilityCard` or `null` when not found.
 */
export async function updateCapabilityCard(input: {
  cardId: string;
  editor: WorkUser;
  changeSummary: string;
  patch: Partial<
    Pick<
      CapabilityCard,
      | "title"
      | "department"
      | "tagline"
      | "summary"
      | "outOfScope"
      | "visibility"
      | "concepts"
      | "rules"
      | "exampleQuestions"
      | "toolConnectors"
      | "referenceDocs"
    >
  >;
}): Promise<CapabilityCard | null> {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) return null;

  if (
    card.ownerId !== input.editor.id &&
    card.ownerEmail.toLowerCase() !== input.editor.email.toLowerCase()
  ) {
    throw new Error("Only the card owner can edit this Capability Card.");
  }

  if (input.patch.title !== undefined) card.title = input.patch.title;
  if (input.patch.department !== undefined)
    card.department = input.patch.department;
  if (input.patch.tagline !== undefined) card.tagline = input.patch.tagline;
  if (input.patch.summary !== undefined) card.summary = input.patch.summary;
  if (input.patch.outOfScope !== undefined)
    card.outOfScope = input.patch.outOfScope;
  if (input.patch.visibility !== undefined)
    card.visibility = input.patch.visibility;

  if (input.patch.concepts !== undefined) {
    const concepts = input.patch.concepts.map((c) => ({
      ...c,
      id: c.id || `concept-${crypto.randomUUID().slice(0, 8)}`,
    }));
    const textsToEmbed = concepts.map(
      (c) =>
        `${card.department} | ${card.title} | ${c.name}: ${c.summary} ${c.details}`,
    );
    const vectors = await embedTexts(textsToEmbed);
    concepts.forEach((c, idx) => {
      c.embedding = vectors[idx];
    });
    card.concepts = concepts;
  }

  if (input.patch.rules !== undefined) {
    card.rules = input.patch.rules.map((r) => ({
      ...r,
      id: r.id || `rule-${crypto.randomUUID().slice(0, 8)}`,
    }));
  }
  if (input.patch.exampleQuestions !== undefined) {
    card.exampleQuestions = input.patch.exampleQuestions.map((q) => ({
      ...q,
      id: q.id || `eq-${crypto.randomUUID().slice(0, 8)}`,
    }));
  }
  if (input.patch.toolConnectors !== undefined) {
    card.toolConnectors = input.patch.toolConnectors.map((t) => ({
      ...t,
      id: t.id || `conn-${crypto.randomUUID().slice(0, 8)}`,
    }));
  }
  if (input.patch.referenceDocs !== undefined) {
    card.referenceDocs = input.patch.referenceDocs.map((d) => ({
      ...d,
      id: d.id || `doc-${crypto.randomUUID().slice(0, 8)}`,
      addedAt: d.addedAt || new Date().toISOString(),
    }));
  }

  card.version += 1;
  card.updatedAt = new Date().toISOString();

  state.versions.unshift({
    id: `ver-${crypto.randomUUID().slice(0, 8)}`,
    cardId: card.id,
    version: card.version,
    changeSummary: input.changeSummary || `Updated card to v${card.version}`,
    authorName: input.editor.name,
    snapshot: {
      title: card.title,
      summary: card.summary,
      conceptsCount: card.concepts.length,
      rulesCount: card.rules.length,
      connectorsCount: card.toolConnectors.length,
      concepts: structuredClone(card.concepts),
      rules: structuredClone(card.rules),
      exampleQuestions: structuredClone(card.exampleQuestions),
      toolConnectors: structuredClone(card.toolConnectors),
    },
    createdAt: card.updatedAt,
  });

  saveGraphState(state);
  await syncCardToNeo4j(card);
  return card;
}

/**
 * @notice Fetches a card together with its invitations, version history, suggestions, and access requests.
 * @param cardId Card ID or slug.
 * @return Card bundle or `null` when not found.
 */
export function getCardDetailsBundle(cardId: string) {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === cardId || c.slug === cardId);
  if (!card) return null;

  const invitations = state.invitations.filter((i) => i.cardId === card.id);
  const versions = state.versions
    .filter((v) => v.cardId === card.id)
    .sort((a, b) => b.version - a.version);
  const suggestions = state.suggestions.filter((s) => s.cardId === card.id);
  const accessRequests = state.accessRequests.filter(
    (r) => r.cardId === card.id,
  );

  return { card, invitations, versions, suggestions, accessRequests };
}

// ============================================================================
// Invitations & Guided Setup Progress
// ============================================================================

/**
 * @notice Creates or re-opens a private recipient invitation for a Capability Card.
 * @param input Target card ID, recipient email/name, and card owner.
 * @return Created or refreshed `CardInvitation`.
 */
export async function createCardInvitation(input: {
  cardId: string;
  invitedEmail: string;
  invitedName?: string;
  inviter: WorkUser;
}): Promise<CardInvitation> {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) throw new Error("Card not found");

  if (
    card.ownerId !== input.inviter.id &&
    card.ownerEmail.toLowerCase() !== input.inviter.email.toLowerCase()
  ) {
    throw new Error("Only the card owner can send invitations.");
  }

  const normEmail = input.invitedEmail.trim().toLowerCase();
  const existing = state.invitations.find(
    (i) => i.cardId === card.id && i.invitedEmail.toLowerCase() === normEmail,
  );

  if (existing) {
    existing.status = "pending";
    existing.revokedAt = undefined;
    existing.invitedName = input.invitedName || existing.invitedName;
    saveGraphState(state);
    await syncInvitationToNeo4j(existing);
    return existing;
  }

  const inv: CardInvitation = {
    id: `inv-${crypto.randomUUID().slice(0, 8)}`,
    token: `tcs_inv_${crypto.randomBytes(12).toString("hex")}`,
    cardId: card.id,
    cardTitle: card.title,
    cardDepartment: card.department,
    invitedEmail: normEmail,
    invitedName: input.invitedName?.trim(),
    invitedByUserId: input.inviter.id,
    invitedByName: input.inviter.name,
    status: "pending",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: [],
    missingAccessConnectorIds: [],
    activated: false,
    createdAt: new Date().toISOString(),
  };

  state.invitations.unshift(inv);
  saveGraphState(state);
  await syncInvitationToNeo4j(inv);
  return inv;
}

/**
 * @notice Looks up an invitation and its parent Capability Card by invite token or ID.
 * @param token Invitation token or ID.
 * @return Matching invitation and card when found.
 */
export function getInvitationByToken(token: string): {
  invitation?: CardInvitation;
  card?: CapabilityCard;
} {
  const state = loadGraphState();
  const invitation = state.invitations.find(
    (i) => i.token === token || i.id === token,
  );
  if (!invitation) return {};
  const card = state.cards.find((c) => c.id === invitation.cardId);
  return { invitation, card };
}

/**
 * @notice Updates recipient setup progress, selected AI assistant, and invitation acceptance.
 * @param input Invitation token/ID, recipient email, and checklist state updates.
 * @return Updated `CardInvitation`.
 */
export async function updateInvitationProgress(input: {
  tokenOrId: string;
  userEmail: string;
  accept?: boolean;
  selectedPlatform?: WorkAIPlatform;
  completedConnectorIds?: string[];
  missingAccessConnectorIds?: string[];
  activated?: boolean;
}): Promise<CardInvitation> {
  const state = loadGraphState();
  const inv = state.invitations.find(
    (i) => i.token === input.tokenOrId || i.id === input.tokenOrId,
  );
  if (!inv) throw new Error("Invitation not found.");
  if (inv.status === "revoked") {
    throw new Error("This invitation has been revoked by the card owner.");
  }

  if (inv.invitedEmail.toLowerCase() !== input.userEmail.trim().toLowerCase()) {
    throw new Error(
      `This private invitation was sent to ${inv.invitedEmail}. You are currently signed in as ${input.userEmail}.`,
    );
  }

  if (input.accept && inv.status === "pending") {
    inv.status = "accepted";
    inv.acceptedAt = new Date().toISOString();
  }
  if (input.selectedPlatform) {
    inv.selectedPlatform = input.selectedPlatform;
  }
  if (input.completedConnectorIds) {
    inv.completedConnectorIds = input.completedConnectorIds;
  }
  if (input.missingAccessConnectorIds) {
    inv.missingAccessConnectorIds = input.missingAccessConnectorIds;
  }
  if (input.activated !== undefined) {
    inv.activated = input.activated;
  }

  saveGraphState(state);
  await syncInvitationToNeo4j(inv);
  return inv;
}

/**
 * @notice Revokes a recipient's invitation and deletes their `INVITED_TO` edge in Neo4j.
 * @param input Invitation ID and card owner performing the revocation.
 * @return Revoked `CardInvitation`.
 */
export async function revokeCardInvitation(input: {
  invitationId: string;
  owner: WorkUser;
}): Promise<CardInvitation> {
  const state = loadGraphState();
  const inv = state.invitations.find((i) => i.id === input.invitationId);
  if (!inv) throw new Error("Invitation not found.");

  const card = state.cards.find((c) => c.id === inv.cardId);
  if (
    !card ||
    (card.ownerId !== input.owner.id &&
      card.ownerEmail.toLowerCase() !== input.owner.email.toLowerCase())
  ) {
    throw new Error("Only the card owner can revoke access.");
  }

  inv.status = "revoked";
  inv.activated = false;
  inv.revokedAt = new Date().toISOString();
  saveGraphState(state);

  await withNeo4jSession(async (session) => {
    await session.run(
      `
      MATCH (i:Invitation {id: $invId})
      SET i.status = 'revoked', i.revokedAt = $revokedAt
      WITH i
      OPTIONAL MATCH (u:User {email: toLower(i.invitedEmail)})-[rel:INVITED_TO]->(c:Card {id: i.cardId})
      DELETE rel
      `,
      { invId: inv.id, revokedAt: inv.revokedAt },
    );
  });

  return inv;
}

/**
 * @notice Records a request for a private card invite or missing workplace tool permission.
 * @param input Card ID, requester details, and request type.
 * @return Created `AccessRequestItem`.
 */
export function createAccessRequest(input: {
  cardId: string;
  requesterEmail: string;
  requesterName: string;
  requestType: "card_invite" | "tool_permission";
  connectorName?: string;
  resourceName?: string;
  note: string;
}): AccessRequestItem {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) throw new Error("Card not found.");

  const reqItem: AccessRequestItem = {
    id: `req-${crypto.randomUUID().slice(0, 8)}`,
    cardId: card.id,
    cardTitle: card.title,
    requesterEmail: input.requesterEmail.toLowerCase(),
    requesterName: input.requesterName,
    requestType: input.requestType,
    connectorName: input.connectorName,
    resourceName: input.resourceName,
    note: input.note,
    status: "open",
    createdAt: new Date().toISOString(),
  };

  state.accessRequests.unshift(reqItem);
  saveGraphState(state);
  return reqItem;
}

// ============================================================================
// Living Cards: Suggestions & Owner Review
// ============================================================================

/**
 * @notice Queues a suggested concept, rule, or example question for maintainer review.
 * @param input Target card ID and proposed addition details.
 * @return Created pending `UpdateSuggestion`.
 */
export function createCardSuggestion(input: {
  cardId: string;
  title: string;
  reason: string;
  sourceQuestion?: string;
  suggestedByEmail?: string;
  suggestedConcept?: UpdateSuggestion["suggestedConcept"];
  suggestedRule?: UpdateSuggestion["suggestedRule"];
  suggestedQuestion?: UpdateSuggestion["suggestedQuestion"];
}): UpdateSuggestion {
  const state = loadGraphState();
  const item: UpdateSuggestion = {
    id: `sug-${crypto.randomUUID().slice(0, 8)}`,
    cardId: input.cardId,
    title: input.title,
    reason: input.reason,
    sourceQuestion: input.sourceQuestion,
    suggestedByEmail: input.suggestedByEmail,
    suggestedConcept: input.suggestedConcept,
    suggestedRule: input.suggestedRule,
    suggestedQuestion: input.suggestedQuestion,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  state.suggestions.unshift(item);
  saveGraphState(state);
  return item;
}

/**
 * @notice Approves or dismisses a suggested card improvement, creating a new card version on approval.
 * @param input Suggestion ID, review action, and card owner.
 * @return Updated suggestion and optional new `CapabilityCard` version.
 */
export async function reviewCardSuggestion(input: {
  suggestionId: string;
  action: "approve" | "dismiss";
  owner: WorkUser;
}): Promise<{ suggestion: UpdateSuggestion; updatedCard?: CapabilityCard }> {
  const state = loadGraphState();
  const sug = state.suggestions.find((s) => s.id === input.suggestionId);
  if (!sug) throw new Error("Suggestion not found.");

  const card = state.cards.find((c) => c.id === sug.cardId);
  if (
    !card ||
    (card.ownerId !== input.owner.id &&
      card.ownerEmail.toLowerCase() !== input.owner.email.toLowerCase())
  ) {
    throw new Error("Only the card owner can review suggestions.");
  }

  if (input.action === "dismiss") {
    sug.status = "dismissed";
    saveGraphState(state);
    return { suggestion: sug };
  }

  const nextConcepts = [...card.concepts];
  const nextRules = [...card.rules];
  const nextQuestions = [...card.exampleQuestions];

  if (sug.suggestedConcept) {
    nextConcepts.push({
      id: `concept-${crypto.randomUUID().slice(0, 8)}`,
      ...sug.suggestedConcept,
    });
  }
  if (sug.suggestedRule) {
    nextRules.push({
      id: `rule-${crypto.randomUUID().slice(0, 8)}`,
      ...sug.suggestedRule,
    });
  }
  if (sug.suggestedQuestion) {
    nextQuestions.push({
      id: `eq-${crypto.randomUUID().slice(0, 8)}`,
      ...sug.suggestedQuestion,
    });
  }

  sug.status = "approved";
  saveGraphState(state);

  const updatedCard = await updateCapabilityCard({
    cardId: card.id,
    editor: input.owner,
    changeSummary: `Approved suggestion: ${sug.title}`,
    patch: {
      concepts: nextConcepts,
      rules: nextRules,
      exampleQuestions: nextQuestions,
    },
  });

  return { suggestion: sug, updatedCard: updatedCard ?? undefined };
}

// ============================================================================
// Neo4j Vector + 1-Hop Relationship Context Assembler (Focused Context Window)
// ============================================================================

/**
 * @notice Computes normalized keyword overlap between a user query and candidate text.
 * @param query User question string.
 * @param target Candidate concept text.
 * @return Overlap score in [0, 1].
 */
function lexicalOverlapScore(query: string, target: string): number {
  const qWords = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (qWords.length === 0) return 0;
  const hay = target.toLowerCase();
  let hits = 0;
  for (const w of qWords) {
    if (hay.includes(w)) hits += 1;
  }
  return hits / qWords.length;
}

/**
 * @notice Assembles a tight AI context window across authorized cards via Neo4j vector + 1-hop traversal.
 * @param input Question string, signed-in user identity, and optional active card filter.
 * @return Grounded `GraphContextPacket` containing matched concepts, rules, connectors, and docs.
 */
export async function assembleGraphContextForQuestion(input: {
  question: string;
  userEmail: string;
  userId?: string;
  selectedCardIds?: string[];
}): Promise<GraphContextPacket> {
  const state = loadGraphState();
  const overview = getWorkspaceOverviewForUser(input.userEmail, input.userId);
  const allAuthorized = [
    ...overview.ownedCards,
    ...overview.sharedCards.map((s) => s.card),
  ];

  const activeCards =
    input.selectedCardIds && input.selectedCardIds.length > 0
      ? allAuthorized.filter((c) => input.selectedCardIds!.includes(c.id))
      : allAuthorized;

  if (activeCards.length === 0) {
    return {
      cardsUsed: [],
      matchedConcepts: [],
      matchedRules: [],
      relevantConnectors: [],
      matchedDocs: [],
      liveGitHubFindings: [],
      discoverableCardStubs: overview.discoverableStubs,
    };
  }

  // Ensure concept embeddings exist on active cards
  let mutated = false;
  for (const card of activeCards) {
    const missing = card.concepts.filter(
      (c) => !c.embedding || c.embedding.length === 0,
    );
    if (missing.length > 0) {
      const vectors = await embedTexts(
        missing.map(
          (c) =>
            `${card.department} | ${card.title} | ${c.name}: ${c.summary} ${c.details}`,
        ),
      );
      missing.forEach((c, idx) => {
        c.embedding = vectors[idx];
      });
      mutated = true;
    }
  }
  if (mutated) saveGraphState(state);

  const queryEmbedding = await embedText(input.question);
  const allowedCardIds = activeCards.map((c) => c.id);

  // Try Neo4j Aura native Vector Index + 1-hop RELATES_TO graph traversal first
  const auraMatches = await withNeo4jSession(async (session) => {
    const res = await session.run(
      `
      CALL db.index.vector.queryNodes('concept_embeddings', 10, $queryEmbedding)
      YIELD node AS c, score
      MATCH (card:Card)-[:COVERS]->(c)
      WHERE card.id IN $allowedCardIds
      OPTIONAL MATCH (c)-[:RELATES_TO]-(hop:Concept)<-[:COVERS]-(hopCard:Card)
      WHERE hopCard.id IN $allowedCardIds
      RETURN card.id AS cardId,
             card.title AS cardTitle,
             card.department AS department,
             c.id AS conceptId,
             c.name AS name,
             c.summary AS summary,
             c.details AS details,
             score AS score,
             collect(DISTINCT {
               cardId: hopCard.id,
               cardTitle: hopCard.title,
               department: hopCard.department,
               name: hop.name,
               summary: hop.summary,
               details: hop.details
             }) AS neighbors
      ORDER BY score DESC
      LIMIT 6
      `,
      { queryEmbedding, allowedCardIds },
    );
    if (res.records.length === 0) return null;
    return res.records.map((r) => r.toObject());
  });

  const matchedConcepts: GraphContextPacket["matchedConcepts"] = [];
  const seenConceptKeys = new Set<string>();

  if (auraMatches && auraMatches.length > 0) {
    for (const row of auraMatches) {
      const key = `${row.cardId}::${row.name}`;
      if (!seenConceptKeys.has(key)) {
        seenConceptKeys.add(key);
        matchedConcepts.push({
          cardId: row.cardId,
          cardTitle: row.cardTitle,
          department: row.department,
          name: row.name,
          summary: row.summary,
          details: row.details,
          score: Number(row.score || 0.8),
          hop: 0,
        });
      }
      for (const hop of row.neighbors || []) {
        if (!hop?.cardId || !hop?.name) continue;
        const hopKey = `${hop.cardId}::${hop.name}`;
        if (!seenConceptKeys.has(hopKey) && matchedConcepts.length < 10) {
          seenConceptKeys.add(hopKey);
          matchedConcepts.push({
            cardId: hop.cardId,
            cardTitle: hop.cardTitle,
            department: hop.department,
            name: hop.name,
            summary: hop.summary,
            details: hop.details,
            score: Number(row.score || 0.7) * 0.88,
            hop: 1,
            viaConcept: row.name,
          });
        }
      }
    }
  } else {
    // Identical Vector + 1-Hop Graph Traversal over in-memory/persisted graph mirror
    const scoredSeeds: Array<{
      card: CapabilityCard;
      concept: CardConcept;
      score: number;
    }> = [];

    for (const card of activeCards) {
      for (const concept of card.concepts) {
        const vecScore = cosineSim(queryEmbedding, concept.embedding);
        const lexScore = lexicalOverlapScore(
          input.question,
          `${card.department} ${card.title} ${concept.name} ${concept.summary} ${concept.details}`,
        );
        const combinedScore = vecScore * 0.72 + lexScore * 0.28;
        scoredSeeds.push({ card, concept, score: combinedScore });
      }
    }

    scoredSeeds.sort((a, b) => b.score - a.score);
    const topSeeds = scoredSeeds.slice(0, 5);

    for (const seed of topSeeds) {
      const seedKey = `${seed.card.id}::${seed.concept.name}`;
      if (!seenConceptKeys.has(seedKey)) {
        seenConceptKeys.add(seedKey);
        matchedConcepts.push({
          cardId: seed.card.id,
          cardTitle: seed.card.title,
          department: seed.card.department,
          name: seed.concept.name,
          summary: seed.concept.summary,
          details: seed.concept.details,
          score: Number(seed.score.toFixed(3)),
          hop: 0,
        });
      }

      // 1-hop graph expansion: explicit relatedConceptNames + cross-card shared concept names
      const targetNames = new Set([
        seed.concept.name.toLowerCase(),
        ...seed.concept.relatedConceptNames.map((n) => n.toLowerCase()),
      ]);

      for (const candidateCard of activeCards) {
        for (const neighbor of candidateCard.concepts) {
          const neighborLower = neighbor.name.toLowerCase();
          const linksBack = neighbor.relatedConceptNames.some(
            (r) => r.toLowerCase() === seed.concept.name.toLowerCase(),
          );
          if (targetNames.has(neighborLower) || linksBack) {
            const hopKey = `${candidateCard.id}::${neighbor.name}`;
            if (!seenConceptKeys.has(hopKey) && matchedConcepts.length < 10) {
              seenConceptKeys.add(hopKey);
              matchedConcepts.push({
                cardId: candidateCard.id,
                cardTitle: candidateCard.title,
                department: candidateCard.department,
                name: neighbor.name,
                summary: neighbor.summary,
                details: neighbor.details,
                score: Number((seed.score * 0.88).toFixed(3)),
                hop: 1,
                viaConcept: seed.concept.name,
              });
            }
          }
        }
      }
    }
  }

  const touchedCardIds = new Set(matchedConcepts.map((m) => m.cardId));
  const touchedConceptNames = new Set(
    matchedConcepts.map((m) => m.name.toLowerCase()),
  );

  const cardsUsed = activeCards
    .filter((c) => touchedCardIds.has(c.id))
    .map((c) => ({
      id: c.id,
      title: c.title,
      department: c.department,
      ownerName: c.ownerName,
      ownerEmail: c.ownerEmail,
      summary: c.summary,
      outOfScope: c.outOfScope,
    }));

  const matchedRules: GraphContextPacket["matchedRules"] = [];
  const relevantConnectors: GraphContextPacket["relevantConnectors"] = [];
  const matchedDocs: GraphContextPacket["matchedDocs"] = [];

  for (const card of activeCards) {
    if (!touchedCardIds.has(card.id)) continue;

    for (const rule of card.rules) {
      const applies =
        rule.conceptNames.length === 0 ||
        rule.conceptNames.some((n) => touchedConceptNames.has(n.toLowerCase()));
      if (applies) {
        matchedRules.push({
          cardId: card.id,
          cardTitle: card.title,
          title: rule.title,
          instruction: rule.instruction,
          authoritySource: rule.authoritySource,
        });
      }
    }

    const inv = state.invitations.find(
      (i) =>
        i.cardId === card.id &&
        i.invitedEmail.toLowerCase() === input.userEmail.toLowerCase() &&
        i.status === "accepted",
    );
    const isOwner =
      card.ownerEmail.toLowerCase() === input.userEmail.toLowerCase();

    for (const conn of card.toolConnectors) {
      relevantConnectors.push({
        cardId: card.id,
        cardTitle: card.title,
        connector: conn,
        userHasCompletedSetup:
          isOwner || Boolean(inv?.completedConnectorIds.includes(conn.id)),
        userMarkedMissingAccess: Boolean(
          inv?.missingAccessConnectorIds.includes(conn.id),
        ),
      });
    }

    for (const doc of card.referenceDocs) {
      matchedDocs.push({
        cardId: card.id,
        cardTitle: card.title,
        title: doc.title,
        excerpt: doc.content.slice(0, 900),
      });
    }
  }

  return {
    cardsUsed,
    matchedConcepts,
    matchedRules,
    relevantConnectors,
    matchedDocs,
    liveGitHubFindings: [],
    discoverableCardStubs: overview.discoverableStubs,
  };
}
