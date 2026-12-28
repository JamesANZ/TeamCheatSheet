/**
 * @title Capability Card & Organization Graph Repository
 * @notice Persists users, organizations, custom teams, cards, invitations, and concept embeddings in Neo4j.
 * @dev Maintains a resilient local/serverless state mirror so queries stay fast and offline-safe.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  AccessRequestItem,
  CapabilityCard,
  CardBookmark,
  CardConcept,
  CardContributor,
  CardGapState,
  CardInvitation,
  CardRule,
  CardSkill,
  CardSystemPrompt,
  CardToolConnector,
  CardSelfTestState,
  CardVersion,
  CardVisibility,
  ConnectionProviderKey,
  Department,
  DomainJoinPolicy,
  EmailDomainChallenge,
  ExampleQuestion,
  GraphContextPacket,
  Organization,
  OrgBranding,
  OrgInvitation,
  OrgJoinRequest,
  OrgMember,
  OrgRole,
  PublicConnectionStatus,
  ReferenceDoc,
  SelfTestQuestion,
  SelfTestRun,
  Team,
  ToolKey,
  UpdateSuggestion,
  UserStoredConnections,
  UserToolPreference,
  WorkAIPlatform,
  WorkUser,
} from "@/lib/types";
import {
  resolveCardAppearance,
  sanitizeCardAppearance,
  sanitizeOrgBranding,
} from "@/lib/cards/appearance";
import {
  deleteStoredRecord,
  listStoredRecords,
  listTombstoneKeys,
  postgresConfigured,
  upsertStoredRecord,
} from "@/lib/db/records";
import { checkNeo4jHealth, withNeo4jSession } from "@/lib/neo4j/driver";
import { peerMayUseCard } from "@/lib/catalog/role-connectors";
import { listUserGitHubOrgs } from "@/lib/connectors/github";
import { cosineSim, embedText, embedTexts } from "@/lib/ai/models";
import {
  accessRequestIdentity,
  applyConnectorSetupUpdate,
  canonicalGithubConnection,
  completeOnboardingProfile,
  connectorSetupLists,
  invitationPhaseStamps,
  nextInviteCode,
  onboardingAfterOrgChange,
  onboardingCompletedFromStep,
  onboardingStepFromRecord,
  readConnectorSetup,
  readableInviteCode,
  transitionAccessRequest,
  transitionInvitation,
  transitionJoinRequest,
  transitionSuggestion,
  type ConnectorSetupPhase,
  type OnboardingStep,
} from "@/lib/state/machines";
import {
  DOMAIN_CODE_MAX_ATTEMPTS,
  DOMAIN_CODE_MAX_SENDS_PER_HOUR,
  DOMAIN_CODE_RESEND_COOLDOWN_MS,
  DOMAIN_CODE_TTL_MS,
  companyMailError,
  domainCodesMatch,
  domainProofRequiredMessage,
  emailDomain,
  hashDomainCode,
  isPersonalEmailDomain,
  newDomainCode,
  parseCompanyMail,
  proofDestination,
  provenWorkEmails,
  userHasProvenDomain,
} from "@/lib/auth/domain-verification";
import { sendDomainVerificationEmail } from "@/lib/email/resend";
import { normalizeMcpServers, withoutMcpSecrets } from "@/lib/cards/mcp-config";
import { snapshotFromCard, snapshotsEqual } from "@/lib/cards/version-snapshot";

interface PersistedGraphState {
  users: WorkUser[];
  organizations: Organization[];
  teams: Team[];
  orgInvitations: OrgInvitation[];
  orgJoinRequests: OrgJoinRequest[];
  cards: CapabilityCard[];
  invitations: CardInvitation[];
  versions: CardVersion[];
  suggestions: UpdateSuggestion[];
  accessRequests: AccessRequestItem[];
  emailChallenges: EmailDomainChallenge[];
  selfTestQuestions: SelfTestQuestion[];
  selfTestRuns: SelfTestRun[];
  gapStates: CardGapState[];
  syncedToAuraAt?: string;
}

const DATA_DIR =
  process.env.TCS_DATA_DIR ||
  (process.env.VERCEL
    ? "/tmp/teamcheatsheet-data"
    : path.join(process.cwd(), ".data"));
const STATE_FILE = path.join(DATA_DIR, "local-graph.json");

declare global {
  // eslint-disable-next-line no-var
  var __teamCheatSheetGraphCacheV2: PersistedGraphState | undefined;
  // eslint-disable-next-line no-var
  var __teamCheatSheetHydratedAt: number | undefined;
  // eslint-disable-next-line no-var
  var __teamCheatSheetHydratePromise: Promise<void> | undefined;
}

const HYDRATE_COOLDOWN_MS = 2_500;

function normalizeState(
  raw: Partial<PersistedGraphState>,
): PersistedGraphState {
  return {
    users: Array.isArray(raw.users) ? raw.users : [],
    organizations: Array.isArray(raw.organizations) ? raw.organizations : [],
    teams: Array.isArray(raw.teams) ? raw.teams : [],
    orgInvitations: Array.isArray(raw.orgInvitations) ? raw.orgInvitations : [],
    orgJoinRequests: Array.isArray(raw.orgJoinRequests)
      ? raw.orgJoinRequests
      : [],
    cards: Array.isArray(raw.cards) ? raw.cards : [],
    invitations: Array.isArray(raw.invitations) ? raw.invitations : [],
    versions: Array.isArray(raw.versions) ? raw.versions : [],
    suggestions: Array.isArray(raw.suggestions) ? raw.suggestions : [],
    accessRequests: Array.isArray(raw.accessRequests) ? raw.accessRequests : [],
    emailChallenges: Array.isArray(raw.emailChallenges)
      ? raw.emailChallenges
      : [],
    selfTestQuestions: Array.isArray(raw.selfTestQuestions)
      ? raw.selfTestQuestions
      : [],
    selfTestRuns: Array.isArray(raw.selfTestRuns) ? raw.selfTestRuns : [],
    gapStates: Array.isArray(raw.gapStates) ? raw.gapStates : [],
    syncedToAuraAt: raw.syncedToAuraAt,
  };
}

/**
 * @notice Loads workspace state from memory cache, disk mirror, or a clean empty workspace.
 */
export function loadGraphState(): PersistedGraphState {
  if (global.__teamCheatSheetGraphCacheV2) {
    global.__teamCheatSheetGraphCacheV2 = normalizeState(
      global.__teamCheatSheetGraphCacheV2,
    );
    return global.__teamCheatSheetGraphCacheV2;
  }

  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedGraphState>;
      const hydrated = normalizeState(parsed);
      global.__teamCheatSheetGraphCacheV2 = hydrated;
      return hydrated;
    }
  } catch {
    // Re-initialize cleanly if unreadable
  }

  const initial = normalizeState({});
  saveGraphState(initial);
  return initial;
}

/**
 * @notice Persists updated state to memory and disk mirror when writable.
 */
function saveGraphState(state: PersistedGraphState): void {
  global.__teamCheatSheetGraphCacheV2 = state;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // Ignore read-only serverless fs errors
  }
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 64) || "item"
  );
}

// ============================================================================
// Password Hashing & Verification
// ============================================================================

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash?: string): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt:")) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

// ============================================================================
// Background Neo4j Sync & Cross-Instance Hydration Helpers
// ============================================================================

type GraphCollectionKey =
  | "users"
  | "organizations"
  | "teams"
  | "orgInvitations"
  | "orgJoinRequests"
  | "cards"
  | "invitations"
  | "versions"
  | "suggestions"
  | "accessRequests"
  | "emailChallenges"
  | "selfTestQuestions"
  | "selfTestRuns"
  | "gapStates";

/**
 * @notice Writes the durable copy to Postgres. Neo4j GraphRecord blobs are only a fallback when Postgres is not configured.
 */
async function syncGraphRecordToNeo4j(
  collection: GraphCollectionKey,
  item: { id: string },
): Promise<boolean> {
  if (postgresConfigured()) {
    return upsertStoredRecord(collection, item);
  }

  const recordKey = `${collection}:${item.id}`;
  const rawJson = JSON.stringify(item);
  const updatedAt = new Date().toISOString();
  const result = await withNeo4jSession(async (session) => {
    await session.run(
      `
      MERGE (gr:GraphRecord {recordKey: $recordKey})
      SET gr.collection = $collection,
          gr.entityId = $entityId,
          gr.rawJson = $rawJson,
          gr.updatedAt = $updatedAt
      `,
      {
        recordKey,
        collection,
        entityId: item.id,
        rawJson,
        updatedAt,
      },
    );
    return true;
  });
  return result === true;
}

async function deleteGraphRecordFromNeo4j(
  collection: GraphCollectionKey,
  entityId: string,
): Promise<void> {
  if (postgresConfigured()) {
    await deleteStoredRecord(collection, entityId);
  }
  await withNeo4jSession(async (session) => {
    await session.run(
      "MATCH (gr:GraphRecord {recordKey: $recordKey}) DETACH DELETE gr",
      { recordKey: `${collection}:${entityId}` },
    );
  });
}

function applyStoredRecords(
  remote: PersistedGraphState,
  records: Array<{ collection: string; rawJson: string }>,
) {
  for (const record of records) {
    const collection = record.collection as GraphCollectionKey;
    if (!(collection in remote)) continue;
    try {
      const parsed = JSON.parse(record.rawJson);
      if (parsed && typeof parsed.id === "string") {
        (remote[collection] as Array<{ id: string }>).push(parsed);
      }
    } catch {
      // Skip a malformed row
    }
  }
}

function mergeById<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of local) {
    map.set(item.id, item);
  }
  for (const item of remote) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

/**
 * @notice Hydrates in-memory state from Neo4j Aura so serverless function instances share durable state.
 */
export async function ensureGraphHydrated(force = false): Promise<void> {
  const now = Date.now();
  if (
    !force &&
    global.__teamCheatSheetHydratedAt !== undefined &&
    now - global.__teamCheatSheetHydratedAt < HYDRATE_COOLDOWN_MS
  ) {
    return;
  }

  if (global.__teamCheatSheetHydratePromise) {
    await global.__teamCheatSheetHydratePromise;
    return;
  }

  global.__teamCheatSheetHydratePromise = (async () => {
    try {
      const stored = await listStoredRecords();
      const tombstones = await listTombstoneKeys();
      const remote = normalizeState({});
      if (stored) applyStoredRecords(remote, stored);
      const knownKeys = new Set(
        (stored || []).map((row) => `${row.collection}:${row.entityId}`),
      );

      const hydrated = await withNeo4jSession(async (session) => {
        const recRes = await session.run(
          "MATCH (gr:GraphRecord) RETURN gr.collection AS collection, gr.entityId AS entityId, gr.rawJson AS rawJson",
        );
        for (const row of recRes.records) {
          const collection = String(
            row.get("collection") || "",
          ) as GraphCollectionKey;
          const entityId = String(row.get("entityId") || "");
          const rawJson = String(row.get("rawJson") || "");
          if (!collection || !rawJson || !(collection in remote)) continue;
          if (tombstones.has(`${collection}:${entityId}`)) continue;
          try {
            const parsed = JSON.parse(rawJson);
            if (!parsed || typeof parsed.id !== "string") continue;
            const list = remote[collection] as Array<{ id: string }>;
            if (list.some((item) => item.id === parsed.id)) continue;
            list.push(parsed);
          } catch {
            // Skip malformed record
          }
        }

        // Recover any legacy User, Organization, and Team nodes written before GraphRecord existed
        const seenUserIds = new Set(remote.users.map((u) => u.id));
        const legacyUsers = await session.run(
          "MATCH (u:User) RETURN properties(u) AS props",
        );
        for (const row of legacyUsers.records) {
          const p = row.get("props") as Record<string, unknown> | null;
          if (!p?.id || !p?.email) continue;
          const uid = String(p.id);
          if (seenUserIds.has(uid)) continue;
          seenUserIds.add(uid);
          remote.users.push({
            id: uid,
            email: String(p.email).toLowerCase(),
            name: String(p.name || p.email),
            role: String(p.role || "Team Member"),
            department: String(p.department || "Operations"),
            whatIOwn: String(p.whatIOwn || ""),
            askMeAbout: Array.isArray(p.askMeAbout)
              ? p.askMeAbout.map(String)
              : [],
            onboardingCompleted: Boolean(p.onboardingCompleted),
            activeOrgId: p.activeOrgId ? String(p.activeOrgId) : undefined,
            githubToken: p.githubToken ? String(p.githubToken) : undefined,
            githubUsername: p.githubUsername
              ? String(p.githubUsername)
              : undefined,
            githubOrgs: Array.isArray(p.githubOrgs)
              ? p.githubOrgs.map(String)
              : undefined,
            personalMcpToken: `tcs_mcp_${crypto
              .createHash("sha256")
              .update(uid)
              .digest("hex")
              .slice(0, 24)}`,
            createdAt: String(p.createdAt || new Date().toISOString()),
          });
        }

        const seenOrgIds = new Set(remote.organizations.map((o) => o.id));
        const legacyOrgs = await session.run(
          `
          MATCH (o:Organization)
          OPTIONAL MATCH (u:User)-[r:MEMBER_OF_ORG]->(o)
          RETURN properties(o) AS orgProps,
                 collect(CASE WHEN u IS NOT NULL THEN {
                   userId: u.id,
                   email: u.email,
                   name: u.name,
                   jobTitle: u.role,
                   department: u.department,
                   orgRole: r.orgRole,
                   joinedAt: r.joinedAt
                 } ELSE null END) AS members
          `,
        );
        for (const row of legacyOrgs.records) {
          const p = row.get("orgProps") as Record<string, unknown> | null;
          if (!p?.id || !p?.name) continue;
          const oid = String(p.id);
          if (seenOrgIds.has(oid)) continue;
          seenOrgIds.add(oid);
          const rawMembers =
            (row.get("members") as Array<Record<string, unknown> | null>) || [];
          remote.organizations.push({
            id: oid,
            name: String(p.name),
            slug: String(p.slug || slugify(String(p.name))),
            description: String(p.description || ""),
            allowedDomain: p.allowedDomain
              ? String(p.allowedDomain)
              : undefined,
            allowedGithubOrg: p.allowedGithubOrg
              ? String(p.allowedGithubOrg)
              : undefined,
            domainJoinPolicy: p.allowedDomain ? "auto_join" : "invite_only",
            ownerId: String(p.ownerId || ""),
            members: rawMembers
              .filter((m): m is Record<string, unknown> => Boolean(m?.userId))
              .map((m) => ({
                userId: String(m.userId),
                email: String(m.email || "").toLowerCase(),
                name: String(m.name || ""),
                orgRole:
                  m.orgRole === "owner" || m.orgRole === "admin"
                    ? m.orgRole
                    : "member",
                jobTitle: String(m.jobTitle || "Team Member"),
                department: String(m.department || "Operations"),
                joinedAt: String(m.joinedAt || new Date().toISOString()),
              })),
            createdAt: String(p.createdAt || new Date().toISOString()),
            updatedAt: String(p.updatedAt || new Date().toISOString()),
          });
        }

        const seenTeamIds = new Set(remote.teams.map((t) => t.id));
        const legacyTeams = await session.run(
          `
          MATCH (tm:Team)
          OPTIONAL MATCH (u:User)-[:MEMBER_OF_TEAM]->(tm)
          RETURN properties(tm) AS teamProps, collect(u.id) AS memberIds
          `,
        );
        for (const row of legacyTeams.records) {
          const p = row.get("teamProps") as Record<string, unknown> | null;
          if (!p?.id || !p?.orgId || !p?.name) continue;
          const tid = String(p.id);
          if (seenTeamIds.has(tid)) continue;
          seenTeamIds.add(tid);
          const memberIds =
            (row.get("memberIds") as Array<string | null>) || [];
          remote.teams.push({
            id: tid,
            orgId: String(p.orgId),
            name: String(p.name),
            slug: String(p.slug || slugify(String(p.name))),
            description: String(p.description || ""),
            defaultTools: Array.isArray(p.defaultTools)
              ? (p.defaultTools as ToolKey[])
              : [],
            memberUserIds: memberIds.filter((id): id is string => Boolean(id)),
            leadUserId: p.leadUserId ? String(p.leadUserId) : undefined,
            createdAt: String(p.createdAt || new Date().toISOString()),
          });
        }

        return remote;
      });

      const snapshot = hydrated || (stored ? remote : null);
      global.__teamCheatSheetHydratedAt = Date.now();
      if (!snapshot) return;

      if (postgresConfigured() && hydrated) {
        const collections: GraphCollectionKey[] = [
          "users",
          "organizations",
          "teams",
          "orgInvitations",
          "orgJoinRequests",
          "cards",
          "invitations",
          "versions",
          "suggestions",
          "accessRequests",
          "emailChallenges",
          "selfTestQuestions",
          "selfTestRuns",
          "gapStates",
        ];
        for (const collection of collections) {
          for (const item of snapshot[collection]) {
            const key = `${collection}:${item.id}`;
            if (knownKeys.has(key) || tombstones.has(key)) continue;
            try {
              await upsertStoredRecord(collection, item);
            } catch (error) {
              console.error(
                "[postgres] Could not backfill",
                key,
                error instanceof Error ? error.message : error,
              );
            }
          }
        }
      }

      const current = loadGraphState();
      const merged: PersistedGraphState = {
        users: mergeById(current.users, snapshot.users),
        organizations: mergeById(current.organizations, snapshot.organizations),
        teams: mergeById(current.teams, snapshot.teams),
        orgInvitations: mergeById(
          current.orgInvitations,
          snapshot.orgInvitations,
        ),
        orgJoinRequests: mergeById(
          current.orgJoinRequests,
          snapshot.orgJoinRequests,
        ),
        cards: mergeById(current.cards, snapshot.cards),
        invitations: mergeById(current.invitations, snapshot.invitations),
        versions: mergeById(current.versions, snapshot.versions),
        suggestions: mergeById(current.suggestions, snapshot.suggestions),
        accessRequests: mergeById(
          current.accessRequests,
          snapshot.accessRequests,
        ),
        emailChallenges: mergeById(
          current.emailChallenges,
          snapshot.emailChallenges,
        ),
        selfTestQuestions: mergeById(
          current.selfTestQuestions,
          snapshot.selfTestQuestions,
        ),
        selfTestRuns: mergeById(current.selfTestRuns, snapshot.selfTestRuns),
        gapStates: mergeById(current.gapStates, snapshot.gapStates),
        syncedToAuraAt: current.syncedToAuraAt || snapshot.syncedToAuraAt,
      };
      saveGraphState(merged);
    } finally {
      global.__teamCheatSheetHydratePromise = undefined;
    }
  })();

  await global.__teamCheatSheetHydratePromise;
}

async function syncUserToNeo4j(user: WorkUser): Promise<void> {
  canonicalizeUserGithub(user);
  await withNeo4jSession(async (session) => {
    await session.run(
      `
      MERGE (u:User {id: $id})
      SET u.email = $email,
          u.workEmail = $workEmail,
          u.name = $name,
          u.role = $role,
          u.department = $department,
          u.whatIOwn = $whatIOwn,
          u.askMeAbout = $askMeAbout,
          u.onboardingStep = $onboardingStep,
          u.activeOrgId = $activeOrgId,
          u.githubUsername = $githubUsername,
          u.githubOrgs = $githubOrgs,
          u.createdAt = $createdAt
      REMOVE u.onboardingCompleted
      `,
      {
        id: user.id,
        email: user.email,
        workEmail: user.workEmail ?? "",
        name: user.name,
        role: user.role,
        department: user.department,
        whatIOwn: user.whatIOwn ?? "",
        askMeAbout: user.askMeAbout ?? [],
        onboardingStep: onboardingStepFromRecord(user),
        activeOrgId: user.activeOrgId ?? "",
        githubUsername:
          user.connections?.github?.username || user.githubUsername || "",
        githubOrgs: user.connections?.github?.orgs || user.githubOrgs || [],
        createdAt: user.createdAt,
      },
    );
  });
  const saved = await syncGraphRecordToNeo4j("users", user);
  if (postgresConfigured() && !saved) {
    throw new Error("Could not save the account.");
  }
}

async function syncOrganizationToNeo4j(org: Organization): Promise<void> {
  await withNeo4jSession(async (session) => {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MERGE (o:Organization {id: $id})
        SET o.name = $name,
            o.slug = $slug,
            o.description = $description,
            o.allowedDomain = $allowedDomain,
            o.allowedGithubOrg = $allowedGithubOrg,
            o.ownerId = $ownerId,
            o.createdAt = $createdAt,
            o.updatedAt = $updatedAt
        WITH o
        OPTIONAL MATCH (u:User)-[r:MEMBER_OF_ORG]->(o)
        DELETE r
        `,
        {
          id: org.id,
          name: org.name,
          slug: org.slug,
          description: org.description,
          allowedDomain: org.allowedDomain ?? "",
          allowedGithubOrg: org.allowedGithubOrg ?? "",
          ownerId: org.ownerId,
          createdAt: org.createdAt,
          updatedAt: org.updatedAt,
        },
      );

      for (const m of org.members) {
        await tx.run(
          `
          MATCH (o:Organization {id: $orgId})
          MERGE (u:User {id: $userId})
          ON CREATE SET u.email = $email, u.name = $name, u.role = $jobTitle, u.department = $department
          MERGE (u)-[r:MEMBER_OF_ORG]->(o)
          SET r.orgRole = $orgRole, r.joinedAt = $joinedAt
          `,
          {
            orgId: org.id,
            userId: m.userId,
            email: m.email.toLowerCase(),
            name: m.name,
            jobTitle: m.jobTitle,
            department: m.department,
            orgRole: m.orgRole,
            joinedAt: m.joinedAt,
          },
        );
      }
    });
  });
  const saved = await syncGraphRecordToNeo4j("organizations", org);
  if (postgresConfigured() && !saved) {
    throw new Error("Could not save the organisation.");
  }
}

async function syncTeamToNeo4j(team: Team): Promise<void> {
  await withNeo4jSession(async (session) => {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MATCH (o:Organization {id: $orgId})
        MERGE (tm:Team {id: $id})
        SET tm.orgId = $orgId,
            tm.name = $name,
            tm.slug = $slug,
            tm.description = $description,
            tm.defaultTools = $defaultTools,
            tm.leadUserId = $leadUserId,
            tm.createdAt = $createdAt
        MERGE (tm)-[:IN_ORG]->(o)
        WITH tm
        OPTIONAL MATCH (u:User)-[r:MEMBER_OF_TEAM]->(tm)
        DELETE r
        `,
        {
          id: team.id,
          orgId: team.orgId,
          name: team.name,
          slug: team.slug,
          description: team.description,
          defaultTools: team.defaultTools,
          leadUserId: team.leadUserId ?? "",
          createdAt: team.createdAt,
        },
      );

      for (const uid of team.memberUserIds) {
        await tx.run(
          `
          MATCH (tm:Team {id: $teamId})
          MATCH (u:User {id: $userId})
          MERGE (u)-[:MEMBER_OF_TEAM]->(tm)
          `,
          { teamId: team.id, userId: uid },
        );
      }
    });
  });
  const saved = await syncGraphRecordToNeo4j("teams", team);
  if (postgresConfigured() && !saved) {
    throw new Error("Could not save the team.");
  }
}

async function syncCardToNeo4j(card: CapabilityCard): Promise<boolean> {
  const result = await withNeo4jSession(async (session) => {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MERGE (owner:User {id: $ownerId})
        ON CREATE SET owner.email = $ownerEmail, owner.name = $ownerName, owner.role = $ownerRole
        MERGE (c:Card {id: $id})
        SET c.slug = $slug,
            c.orgId = $orgId,
            c.teamId = $teamId,
            c.teamName = $teamName,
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
            c.version = $version,
            c.createdAt = $createdAt,
            c.updatedAt = $updatedAt
        REMOVE c.status
        MERGE (owner)-[:OWNS]->(c)
        WITH c
        OPTIONAL MATCH (c)-[oldOrgRel:BELONGS_TO_ORG|BELONGS_TO_TEAM]->()
        DELETE oldOrgRel
        WITH c
        OPTIONAL MATCH (c)-[oldRel:COVERS|HAS_RULE|HAS_QUESTION|USES_TOOL|HAS_BOOKMARK|HAS_DOC]->(oldNode)
        DETACH DELETE oldNode
        `,
        {
          id: card.id,
          slug: card.slug,
          orgId: card.orgId ?? "",
          teamId: card.teamId ?? "",
          teamName: card.teamName ?? "",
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
          version: card.version,
          createdAt: card.createdAt,
          updatedAt: card.updatedAt,
        },
      );

      if (card.orgId) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          OPTIONAL MATCH (o:Organization {id: $orgId})
          FOREACH (_ IN CASE WHEN o IS NOT NULL THEN [1] ELSE [] END |
            MERGE (c)-[:BELONGS_TO_ORG]->(o)
          )
          `,
          { cardId: card.id, orgId: card.orgId },
        );
      }

      if (card.teamId) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          OPTIONAL MATCH (tm:Team {id: $teamId})
          FOREACH (_ IN CASE WHEN tm IS NOT NULL THEN [1] ELSE [] END |
            MERGE (c)-[:BELONGS_TO_TEAM]->(tm)
          )
          `,
          { cardId: card.id, teamId: card.teamId },
        );
      }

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

      for (const bm of card.bookmarks || []) {
        await tx.run(
          `
          MATCH (c:Card {id: $cardId})
          MERGE (b:Bookmark {id: $id})
          SET b.cardId = $cardId,
              b.label = $label,
              b.target = $target,
              b.toolKey = $toolKey,
              b.note = $note
          MERGE (c)-[:HAS_BOOKMARK]->(b)
          `,
          {
            cardId: card.id,
            id: bm.id,
            label: bm.label,
            target: bm.target,
            toolKey: bm.toolKey ?? "",
            note: bm.note,
          },
        );
      }
    });
    return true;
  });
  if (result !== true) {
    console.error("[syncCardToNeo4j] Knowledge graph update skipped:", card.id);
  }
  const recorded = await syncGraphRecordToNeo4j("cards", card);
  if (postgresConfigured()) return recorded;
  return result === true && recorded;
}

async function syncInvitationToNeo4j(inv: CardInvitation): Promise<void> {
  writeConnectorSetup(inv);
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
            i.createdAt = $createdAt,
            i.acceptedAt = $acceptedAt,
            i.revokedAt = $revokedAt
        REMOVE i.activated
        MERGE (i)-[:FOR_CARD]->(c)
        WITH i, c
        OPTIONAL MATCH (u:User {email: toLower($invitedEmail)})
        FOREACH (_ IN CASE WHEN u IS NOT NULL AND $status = 'accepted' THEN [1] ELSE [] END |
          MERGE (u)-[:INVITED_TO]->(c)
          MERGE (u)-[:HAS_INVITATION]->(i)
        )
        WITH i, c
        OPTIONAL MATCH (u2:User {email: toLower($invitedEmail)})-[rel:INVITED_TO]->(c)
        FOREACH (_ IN CASE WHEN $status <> 'accepted' AND rel IS NOT NULL THEN [1] ELSE [] END |
          DELETE rel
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
          createdAt: inv.createdAt,
          acceptedAt: inv.acceptedAt ?? "",
          revokedAt: inv.revokedAt ?? "",
        },
      );
    });
  });
  await syncGraphRecordToNeo4j("invitations", inv);
}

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

  for (const user of state.users) {
    await syncUserToNeo4j(user);
  }
  for (const org of state.organizations) {
    await syncOrganizationToNeo4j(org);
  }
  for (const team of state.teams) {
    await syncTeamToNeo4j(team);
  }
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
// Users, Registration, Authentication & Personal Profile
// ============================================================================

function settleOnboarding(user: WorkUser, markProfileComplete?: boolean): void {
  const step = markProfileComplete
    ? completeOnboardingProfile({
        name: user.name,
        role: user.role,
        activeOrgId: user.activeOrgId,
      })
    : onboardingStepFromRecord(user);
  user.onboardingStep = step;
  delete user.onboardingCompleted;
}

function placeUserInOrg(user: WorkUser, orgId: string | undefined): void {
  const step = onboardingStepFromRecord(user);
  user.activeOrgId = orgId || undefined;
  user.onboardingStep = onboardingAfterOrgChange(step, user.activeOrgId);
  delete user.onboardingCompleted;
}

/**
 * @notice Copies a legacy top-level GitHub token into `connections.github`
 * and drops the mirror fields so later reads have one connection.
 */
export function canonicalizeUserGithub(user: WorkUser): WorkUser {
  const github = canonicalGithubConnection({
    nested: user.connections?.github,
    legacyToken: user.githubToken,
    legacyUsername: user.githubUsername,
    legacyOrgs: user.githubOrgs,
    now: new Date().toISOString(),
  });
  user.connections = user.connections || {};
  delete user.githubToken;
  if (github) {
    user.connections.github = github;
    delete user.githubUsername;
    delete user.githubOrgs;
  } else {
    delete user.connections.github;
  }
  settleOnboarding(user, false);
  return user;
}

function commitInvitationPhase(
  inv: {
    status: "pending" | "accepted" | "revoked";
    acceptedAt?: string;
    revokedAt?: string;
  },
  event: "accept" | "revoke" | "reopen",
): void {
  const status = transitionInvitation(inv.status, event);
  const stamps = invitationPhaseStamps(status, new Date().toISOString());
  inv.status = status;
  if (stamps.acceptedAt) inv.acceptedAt = stamps.acceptedAt;
  else delete inv.acceptedAt;
  if (stamps.revokedAt) inv.revokedAt = stamps.revokedAt;
  else delete inv.revokedAt;
}

function writeConnectorSetup(
  inv: CardInvitation,
  update?: { completed?: string[]; missing?: string[] },
): Record<string, ConnectorSetupPhase> {
  const current = readConnectorSetup(inv);
  const next = update ? applyConnectorSetupUpdate(current, update) : current;
  const lists = connectorSetupLists(next);
  inv.connectorSetup = next;
  inv.completedConnectorIds = lists.completedConnectorIds;
  inv.missingAccessConnectorIds = lists.missingAccessConnectorIds;
  return next;
}

function resolveOpenCardInvites(
  state: PersistedGraphState,
  cardId: string,
  email: string,
): void {
  const norm = email.trim().toLowerCase();
  for (const req of state.accessRequests) {
    if (
      req.cardId === cardId &&
      req.requesterEmail.toLowerCase() === norm &&
      req.requestType === "card_invite" &&
      req.status === "open"
    ) {
      req.status = transitionAccessRequest(req.status, "resolve");
      void syncGraphRecordToNeo4j("accessRequests", req);
    }
  }
}

/**
 * @notice Canonical GitHub token: `connections.github.accessToken` only.
 */
export function getGithubAccessToken(user: WorkUser): string {
  return canonicalizeUserGithub(user).connections?.github?.accessToken || "";
}

export function isGithubConnected(user: WorkUser): boolean {
  return Boolean(getGithubAccessToken(user));
}

export function getUserConnectionsStatus(
  user: WorkUser,
): PublicConnectionStatus[] {
  const canonical = canonicalizeUserGithub(user);
  const c = canonical.connections || {};
  const ghConnected = isGithubConnected(canonical);
  const ghAccount = c.github?.username || null;

  return [
    {
      provider: "claude",
      // Live connector only — file imports are not a connection.
      connected: Boolean(c.claude?.apiKey),
      accountLabel: c.claude?.workspaceLabel || null,
      connectedAt: c.claude?.connectedAt || null,
      summary: c.claude?.apiKey
        ? `API connected${c.claude.importedSkillsCount ? ` (${c.claude.importedSkillsCount} skills)` : ""}`
        : c.claude?.importedSkillsCount
          ? `${c.claude.importedSkillsCount} items imported (not API-linked)`
          : null,
    },
    {
      provider: "chatgpt",
      connected: Boolean(c.chatgpt?.apiKey),
      accountLabel: c.chatgpt?.workspaceLabel || null,
      connectedAt: c.chatgpt?.connectedAt || null,
      summary: c.chatgpt?.apiKey
        ? `API connected${c.chatgpt.importedItemsCount ? ` (${c.chatgpt.importedItemsCount} items)` : ""}`
        : c.chatgpt?.importedItemsCount
          ? `${c.chatgpt.importedItemsCount} items imported (not API-linked)`
          : null,
    },
    {
      provider: "github",
      connected: ghConnected,
      accountLabel: ghAccount ? `@${ghAccount}` : null,
      connectedAt: c.github?.connectedAt || null,
      summary: ghConnected
        ? ghAccount
          ? `Connected as @${ghAccount}`
          : "Token active"
        : null,
    },
    {
      provider: "google_drive",
      connected: Boolean(c.google_drive?.accessToken),
      accountLabel: c.google_drive?.email || null,
      connectedAt: c.google_drive?.connectedAt || null,
      summary: c.google_drive?.accessToken
        ? c.google_drive.email || "Google account linked"
        : null,
    },
    {
      provider: "slack",
      connected: Boolean(c.slack?.accessToken),
      accountLabel: c.slack?.teamName || null,
      connectedAt: c.slack?.connectedAt || null,
      summary: c.slack?.accessToken
        ? c.slack.teamName || "Workspace connected"
        : null,
    },
    {
      provider: "notion",
      connected: Boolean(c.notion?.accessToken),
      accountLabel: c.notion?.workspaceName || null,
      connectedAt: c.notion?.connectedAt || null,
      summary: c.notion?.accessToken
        ? c.notion.workspaceName || "Workspace connected"
        : null,
    },
  ];
}

export function toPublicUserProfile(user: WorkUser) {
  const canonical = canonicalizeUserGithub(user);
  const step = canonical.onboardingStep || onboardingStepFromRecord(canonical);
  const ghConnected = isGithubConnected(canonical);
  const ghUsername = canonical.connections?.github?.username || null;
  const ghOrgs = canonical.connections?.github?.orgs || [];

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    workEmail: user.workEmail || "",
    role: user.role,
    department: user.department,
    whatIOwn: user.whatIOwn || "",
    askMeAbout: user.askMeAbout || [],
    preferredTools: user.preferredTools || [],
    personalContextDocs: user.personalContextDocs || [],
    personalSkills: user.personalSkills || [],
    personalSystemPrompts: user.personalSystemPrompts || [],
    connectionsStatus: getUserConnectionsStatus(canonical),
    onboardingCompleted: onboardingCompletedFromStep(step),
    activeOrgId: user.activeOrgId || null,
    githubConnected: ghConnected,
    githubUsername: ghUsername,
    githubOrgs: ghOrgs,
    personalMcpToken: user.personalMcpToken || "",
    createdAt: user.createdAt,
  };
}

export async function registerWorkUser(input: {
  email: string;
  password: string;
  name: string;
  role?: string;
  department: Department;
  whatIOwn?: string;
}): Promise<WorkUser> {
  await ensureGraphHydrated();
  const state = loadGraphState();
  const normalizedEmail = input.email.trim().toLowerCase();

  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    throw new Error("Enter a valid work email address.");
  }
  if (!input.password || input.password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }

  const existing = state.users.find(
    (u) => u.email.toLowerCase() === normalizedEmail,
  );
  if (existing && existing.passwordHash) {
    throw new Error(
      "An account with this email already exists. Please sign in instead.",
    );
  }

  const departmentLabel = input.department.trim() || "Operations";
  const jobTitle = input.role?.trim() || departmentLabel;
  const passwordHash = hashPassword(input.password);

  let user: WorkUser;
  if (existing) {
    existing.name = input.name.trim() || existing.name;
    existing.role = jobTitle;
    existing.department = departmentLabel;
    existing.passwordHash = passwordHash;
    if (input.whatIOwn?.trim() && !existing.whatIOwn) {
      existing.whatIOwn = input.whatIOwn.trim();
    }
    if (!existing.personalMcpToken) {
      existing.personalMcpToken = `tcs_mcp_${crypto.randomBytes(12).toString("hex")}`;
    }
    user = existing;
  } else {
    user = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      email: normalizedEmail,
      passwordHash,
      name:
        input.name.trim() ||
        normalizedEmail.split("@")[0].replace(/[._-]/g, " "),
      role: jobTitle,
      department: departmentLabel,
      whatIOwn: input.whatIOwn?.trim() || "",
      askMeAbout: [],
      preferredTools: [],
      personalContextDocs: [],
      onboardingStep: "account",
      personalMcpToken: `tcs_mcp_${crypto.randomBytes(12).toString("hex")}`,
      createdAt: new Date().toISOString(),
    };
    state.users.push(user);
  }

  saveGraphState(state);
  await syncUserToNeo4j(user);
  return user;
}

export function authenticateWorkUser(
  email: string,
  password: string,
): WorkUser | null {
  const user = getUserByEmail(email);
  if (!user || !user.passwordHash) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  return user;
}

export async function upsertWorkUser(input: {
  id?: string;
  email: string;
  workEmail?: string;
  verifiedEmails?: string[];
  name?: string;
  role?: string;
  department?: Department;
  whatIOwn?: string;
  image?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: OnboardingStep;
  activeOrgId?: string;
  githubToken?: string;
  githubUsername?: string;
  githubOrgs?: string[];
  preferredGithubWorkOrg?: string;
  googleAccessToken?: string;
  googleRefreshToken?: string;
}): Promise<WorkUser> {
  const state = loadGraphState();
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanVerifiedEmails = Array.from(
    new Set(
      [normalizedEmail, ...(input.verifiedEmails || [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes("@")),
    ),
  );
  const cleanWorkEmail = input.workEmail?.trim().toLowerCase() || undefined;
  const cleanGhOrgs = input.githubOrgs
    ? Array.from(new Set(input.githubOrgs.map((o) => o.trim()).filter(Boolean)))
    : undefined;
  const now = new Date().toISOString();

  let user =
    (input.id ? state.users.find((u) => u.id === input.id) : undefined) ||
    state.users.find((u) =>
      cleanVerifiedEmails.includes(u.email.toLowerCase()),
    ) ||
    state.users.find((u) =>
      (u.verifiedEmails || []).some((ve) =>
        cleanVerifiedEmails.includes(ve.toLowerCase()),
      ),
    ) ||
    (input.githubUsername
      ? state.users.find((u) => {
          const name =
            u.connections?.github?.username || u.githubUsername || "";
          return (
            name.length > 0 &&
            name.toLowerCase() === input.githubUsername!.toLowerCase()
          );
        })
      : undefined);

  if (!user) {
    const connections: UserStoredConnections = {};
    if (input.githubToken) {
      connections.github = {
        accessToken: input.githubToken,
        username: input.githubUsername,
        orgs: cleanGhOrgs,
        connectedAt: now,
      };
    }
    if (input.googleAccessToken) {
      connections.google_drive = {
        accessToken: input.googleAccessToken,
        refreshToken: input.googleRefreshToken,
        email: normalizedEmail,
        connectedAt: now,
      };
    }

    user = {
      id: input.id || `user-${crypto.randomUUID().slice(0, 8)}`,
      email: normalizedEmail,
      workEmail: cleanWorkEmail,
      verifiedEmails: cleanVerifiedEmails,
      name:
        input.name?.trim() ||
        normalizedEmail.split("@")[0].replace(/[._-]/g, " "),
      role: input.role?.trim() || "Team Member",
      department: input.department?.trim() || "Operations",
      whatIOwn: input.whatIOwn?.trim() || "",
      askMeAbout: [],
      preferredTools: [],
      personalContextDocs: [],
      personalSkills: [],
      personalSystemPrompts: [],
      connections,
      onboardingStep: input.onboardingStep
        ? onboardingStepFromRecord({
            onboardingStep: input.onboardingStep,
            name: input.name,
            role: input.role,
            activeOrgId: input.activeOrgId,
          })
        : input.onboardingCompleted
          ? completeOnboardingProfile({
              name: input.name,
              role: input.role,
              activeOrgId: input.activeOrgId,
            })
          : "account",
      activeOrgId: input.activeOrgId || undefined,
      image: input.image,
      preferredGithubWorkOrg: input.preferredGithubWorkOrg?.trim() || undefined,
      personalMcpToken: `tcs_mcp_${crypto.randomBytes(12).toString("hex")}`,
      createdAt: now,
    };
    state.users.push(user);
  } else {
    if (input.name?.trim() && (!user.name || user.name === "Team Member")) {
      user.name = input.name.trim();
    }
    if (input.role?.trim()) user.role = input.role.trim();
    if (input.department?.trim()) user.department = input.department.trim();
    if (input.whatIOwn?.trim() && !user.whatIOwn?.trim()) {
      user.whatIOwn = input.whatIOwn.trim();
    }
    if (input.image) user.image = input.image;
    if (input.activeOrgId && !user.activeOrgId) {
      placeUserInOrg(user, input.activeOrgId);
    }
    if (input.onboardingCompleted) {
      settleOnboarding(user, true);
    }
    user.verifiedEmails = Array.from(
      new Set([
        ...(user.verifiedEmails || [user.email]),
        ...cleanVerifiedEmails,
      ]),
    );
    // Only an address the person typed counts as their work email.
    // GitHub verified addresses stay on the account for domain matching,
    // and must not replace the work email (an old employer address will
    // otherwise keep coming back).
    if (cleanWorkEmail) {
      user.workEmail = cleanWorkEmail;
    }

    user.connections = user.connections || {};

    if (input.githubToken !== undefined) {
      if (input.githubToken) {
        user.connections.github = {
          accessToken: input.githubToken,
          username:
            input.githubUsername || user.connections.github?.username,
          orgs: cleanGhOrgs ?? user.connections.github?.orgs,
          connectedAt: now,
        };
      } else {
        delete user.connections.github;
      }
    }
    if (
      input.githubUsername &&
      user.connections.github &&
      input.githubToken !== ""
    ) {
      user.connections.github.username = input.githubUsername;
    }
    if (cleanGhOrgs !== undefined) {
      if (user.connections.github) {
        user.connections.github.orgs = cleanGhOrgs;
        delete user.githubOrgs;
      } else {
        user.githubOrgs = cleanGhOrgs;
      }
    }
    if (input.preferredGithubWorkOrg !== undefined) {
      user.preferredGithubWorkOrg =
        input.preferredGithubWorkOrg.trim() || undefined;
    }
    if (input.googleAccessToken) {
      user.connections.google_drive = {
        accessToken: input.googleAccessToken,
        refreshToken:
          input.googleRefreshToken ||
          user.connections.google_drive?.refreshToken,
        email: normalizedEmail,
        connectedAt: now,
      };
    }
    if (!user.personalMcpToken) {
      user.personalMcpToken = `tcs_mcp_${crypto.randomBytes(12).toString("hex")}`;
    }
  }

  saveGraphState(state);
  await syncUserToNeo4j(user);
  return user;
}

export async function updateUserConnection<K extends ConnectionProviderKey>(
  userId: string,
  provider: K,
  value: UserStoredConnections[K] | null,
): Promise<WorkUser> {
  const state = loadGraphState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) {
    throw new Error("User account not found.");
  }

  user.connections = user.connections || {};
  if (value === null) {
    delete user.connections[provider];
  } else {
    user.connections[provider] = value;
  }

  saveGraphState(state);
  await syncUserToNeo4j(user);
  return user;
}

export async function updateUserProfile(input: {
  userId: string;
  name?: string;
  workEmail?: string;
  role?: string;
  department?: Department;
  whatIOwn?: string;
  askMeAbout?: string[];
  preferredTools?: UserToolPreference[];
  personalContextDocs?: ReferenceDoc[];
  personalSkills?: CardSkill[];
  personalSystemPrompts?: CardSystemPrompt[];
  onboardingCompleted?: boolean;
  activeOrgId?: string;
}): Promise<WorkUser> {
  const state = loadGraphState();
  const user = state.users.find((u) => u.id === input.userId);
  if (!user) {
    throw new Error("User account not found.");
  }

  if (input.name !== undefined && input.name.trim()) {
    user.name = input.name.trim();
  }
  if (input.workEmail !== undefined) {
    const cleanWork = input.workEmail.trim().toLowerCase();
    user.workEmail = cleanWork.includes("@") ? cleanWork : undefined;
  }
  if (input.role !== undefined && input.role.trim()) {
    user.role = input.role.trim();
  }
  if (input.department !== undefined && input.department.trim()) {
    user.department = input.department.trim();
  }
  if (input.whatIOwn !== undefined) {
    user.whatIOwn = input.whatIOwn.trim();
  }
  if (input.askMeAbout !== undefined) {
    user.askMeAbout = input.askMeAbout.map((s) => s.trim()).filter(Boolean);
  }
  if (input.preferredTools !== undefined) {
    user.preferredTools = input.preferredTools.map((t) => ({
      id: t.id || `utool-${crypto.randomUUID().slice(0, 8)}`,
      toolKey: t.toolKey,
      name: t.name.trim(),
      resources: (t.resources || []).map((r) => r.trim()).filter(Boolean),
      notes: (t.notes || "").trim(),
    }));
  }
  if (input.personalContextDocs !== undefined) {
    const now = new Date().toISOString();
    user.personalContextDocs = input.personalContextDocs.map((d) => ({
      id: d.id || `pdoc-${crypto.randomUUID().slice(0, 8)}`,
      title: d.title.trim(),
      content: d.content,
      docType: d.docType || "notes",
      addedAt: d.addedAt || now,
    }));
  }
  if (input.personalSkills !== undefined) {
    const now = new Date().toISOString();
    user.personalSkills = input.personalSkills.map((s) => ({
      id: s.id || `skill-${crypto.randomUUID().slice(0, 8)}`,
      name: s.name.trim(),
      description: s.description.trim(),
      instructions: s.instructions,
      sourceTool: s.sourceTool || "custom",
      addedAt: s.addedAt || now,
    }));
  }
  if (input.personalSystemPrompts !== undefined) {
    const now = new Date().toISOString();
    user.personalSystemPrompts = input.personalSystemPrompts.map((p) => ({
      id: p.id || `sp-${crypto.randomUUID().slice(0, 8)}`,
      title: p.title.trim(),
      promptText: p.promptText,
      sourceTool: p.sourceTool || "custom",
      addedAt: p.addedAt || now,
    }));
  }
  if (input.activeOrgId !== undefined) {
    placeUserInOrg(user, input.activeOrgId || undefined);
  }
  if (input.onboardingCompleted) {
    settleOnboarding(user, true);
  }

  // Membership rows keep their own copy of name, title, and email.
  // Refresh every copy, including the email, or the org page stays on the
  // address captured at join time (often an old GitHub-verified address).
  const touchedOrgs: Organization[] = [];
  for (const org of state.organizations) {
    const member = org.members.find((m) => m.userId === user.id);
    if (!member) continue;
    if (refreshOrgMemberFromUser(member, user)) {
      org.updatedAt = new Date().toISOString();
      touchedOrgs.push(org);
    }
  }

  saveGraphState(state);
  await syncUserToNeo4j(user);
  for (const org of touchedOrgs) {
    await syncOrganizationToNeo4j(org);
  }
  return user;
}

/** Address shown for this person on organisation member lists. */
export function contactEmailForUser(user: WorkUser): string {
  const work = user.workEmail?.trim().toLowerCase();
  if (work && work.includes("@")) return work;
  return user.email.trim().toLowerCase();
}

function refreshOrgMemberFromUser(member: OrgMember, user: WorkUser): boolean {
  const email = contactEmailForUser(user);
  const changed =
    member.email !== email ||
    member.name !== user.name ||
    member.jobTitle !== user.role ||
    member.department !== user.department;
  member.email = email;
  member.name = user.name;
  member.jobTitle = user.role;
  member.department = user.department;
  return changed;
}

function organizationWithLiveMembers(
  org: Organization,
  users: WorkUser[],
): Organization {
  const members = org.members.map((member) => {
    const account = users.find((u) => u.id === member.userId);
    if (!account) return member;
    return {
      ...member,
      email: contactEmailForUser(account),
      name: account.name || member.name,
      jobTitle: account.role || member.jobTitle,
      department: account.department || member.department,
    };
  });
  return { ...org, members };
}

export function getUserByEmail(email: string): WorkUser | undefined {
  const state = loadGraphState();
  const norm = email.trim().toLowerCase();
  return (
    state.users.find((u) => u.email.toLowerCase() === norm) ||
    state.users.find((u) =>
      (u.verifiedEmails || []).some((ve) => ve.toLowerCase() === norm),
    )
  );
}

export function getUserById(userId: string): WorkUser | undefined {
  const state = loadGraphState();
  return state.users.find((u) => u.id === userId);
}

export function getUserByMcpToken(token: string): WorkUser | undefined {
  const state = loadGraphState();
  return state.users.find((u) => u.personalMcpToken === token.trim());
}

// ============================================================================
// Organizations, Custom Teams & Member Management
// ============================================================================

export function extractWorkEmailDomain(email: string): string | null {
  const domain = emailDomain(email);
  if (!domain || isPersonalEmailDomain(domain)) return null;
  return domain;
}

export function getVerifiedEmailsForUser(user: WorkUser): string[] {
  return Array.from(
    new Set(
      [user.email, ...(user.verifiedEmails || [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes("@")),
    ),
  );
}

export function extractVerifiedWorkDomainsForUser(user: WorkUser): string[] {
  return Array.from(
    new Set(
      provenWorkEmails(user)
        .map((email) => extractWorkEmailDomain(email))
        .filter((d): d is string => Boolean(d)),
    ),
  );
}

function normalizeGithubOrgHandle(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .split("/")[0]
    .trim();
  return cleaned || undefined;
}

function getOrgRoleForUser(
  org: Organization,
  userId: string,
  userEmail?: string,
): OrgRole | null {
  const normEmail = userEmail?.trim().toLowerCase();
  const member = org.members.find(
    (m) =>
      m.userId === userId ||
      (Boolean(normEmail) && m.email.toLowerCase() === normEmail),
  );
  return member ? member.orgRole : null;
}

export function getOrganizationById(orgId: string): Organization | null {
  const state = loadGraphState();
  return state.organizations.find((org) => org.id === orgId) || null;
}

export function appearanceForCard(card: CapabilityCard) {
  const organization = card.orgId ? getOrganizationById(card.orgId) : null;
  return resolveCardAppearance(card, organization);
}

export function listOrganizationsForUser(
  userId: string,
  userEmail?: string,
): Organization[] {
  const state = loadGraphState();
  const normEmail = userEmail?.trim().toLowerCase();
  return state.organizations.filter((org) =>
    org.members.some(
      (m) =>
        m.userId === userId ||
        (Boolean(normEmail) && m.email.toLowerCase() === normEmail),
    ),
  );
}

export function listTeamsForOrganization(orgId: string): Team[] {
  const state = loadGraphState();
  return state.teams.filter((t) => t.orgId === orgId);
}

function assertOwnerCanClaimDomain(user: WorkUser, rawDomain: string): string {
  const parsed = parseCompanyMail(rawDomain);
  if (!parsed.ok) {
    throw new Error(companyMailError(parsed.reason));
  }
  if (!userHasProvenDomain(user, parsed.domain)) {
    const destination =
      proofDestination(parsed, user.email) || `an address at @${parsed.domain}`;
    throw new Error(domainProofRequiredMessage(destination, parsed.domain));
  }
  return parsed.domain;
}

function challengeIdFor(userId: string, email: string): string {
  return `edc-${crypto
    .createHash("sha256")
    .update(`${userId}|${email}`)
    .digest("hex")
    .slice(0, 16)}`;
}

/**
 * @notice Emails a 6-digit code to a mailbox on the domain being claimed.
 */
export async function sendWorkDomainCode(input: {
  user: WorkUser;
  email: string;
  domain: string;
}): Promise<{ alreadyVerified: boolean; email: string; domain: string }> {
  const parsedEmail = parseCompanyMail(input.email);
  const parsedDomain = parseCompanyMail(input.domain);
  const parsed = parsedEmail.ok
    ? parsedEmail
    : parsedDomain.ok
      ? parsedDomain
      : parsedEmail.reason !== "empty"
        ? parsedEmail
        : parsedDomain;
  if (!parsed.ok) {
    throw new Error(companyMailError(parsed.reason));
  }
  if (
    parsedEmail.ok &&
    parsedDomain.ok &&
    parsedEmail.domain !== parsedDomain.domain
  ) {
    throw new Error(
      `Use an address at @${parsedDomain.domain}. That is the domain you are adding.`,
    );
  }
  const domain = parsedDomain.ok ? parsedDomain.domain : parsed.domain;
  const email =
    (parsedEmail.ok ? parsedEmail.mailbox : null) ||
    proofDestination(parsed, input.user.email);
  if (!email || emailDomain(email) !== domain) {
    throw new Error(
      `Enter the @${domain} address the code should go to, such as you@${domain}.`,
    );
  }
  if (
    userHasProvenDomain(input.user, domain) &&
    provenWorkEmails(input.user).includes(email)
  ) {
    return { alreadyVerified: true, email, domain };
  }

  const state = loadGraphState();
  const now = Date.now();
  const id = challengeIdFor(input.user.id, email);
  const existing = state.emailChallenges.find((item) => item.id === id);
  const windowStarted = existing
    ? new Date(existing.windowStartedAt).getTime()
    : now;
  const inWindow = existing && now - windowStarted < 60 * 60 * 1000;
  const sendCount = inWindow ? existing.sendCount : 0;
  if (
    inWindow &&
    now - new Date(existing.lastSentAt).getTime() <
      DOMAIN_CODE_RESEND_COOLDOWN_MS
  ) {
    throw new Error("Wait a minute before sending another code.");
  }
  if (sendCount >= DOMAIN_CODE_MAX_SENDS_PER_HOUR) {
    throw new Error(
      "Too many codes were sent to that address. Try again in an hour.",
    );
  }

  const code = newDomainCode();
  const challenge: EmailDomainChallenge = {
    id,
    userId: input.user.id,
    email,
    domain,
    codeHash: hashDomainCode(email, code),
    expiresAt: new Date(now + DOMAIN_CODE_TTL_MS).toISOString(),
    attempts: 0,
    lastSentAt: new Date(now).toISOString(),
    sendCount: sendCount + 1,
    windowStartedAt: new Date(inWindow ? windowStarted : now).toISOString(),
  };
  const index = state.emailChallenges.findIndex((item) => item.id === id);
  if (index >= 0) state.emailChallenges[index] = challenge;
  else state.emailChallenges.unshift(challenge);
  saveGraphState(state);
  await syncGraphRecordToNeo4j("emailChallenges", challenge);

  try {
    await sendDomainVerificationEmail({ to: email, domain, code });
  } catch (error) {
    const latest = loadGraphState();
    latest.emailChallenges = latest.emailChallenges.filter(
      (item) => item.id !== id,
    );
    saveGraphState(latest);
    await deleteGraphRecordFromNeo4j("emailChallenges", id);
    throw error;
  }

  return { alreadyVerified: false, email, domain };
}

/**
 * @notice Checks the emailed code and records that mailbox as proven.
 */
export async function confirmWorkDomainCode(input: {
  user: WorkUser;
  email: string;
  code: string;
}): Promise<{ email: string; domain: string }> {
  const email = input.email.trim().toLowerCase();
  const code = input.code.trim();
  if (!/^\d{6}$/.test(code)) {
    throw new Error("Enter the 6-digit code from the email.");
  }

  const state = loadGraphState();
  const id = challengeIdFor(input.user.id, email);
  const challenge = state.emailChallenges.find(
    (item) => item.id === id && item.userId === input.user.id,
  );
  if (!challenge) {
    throw new Error("Send a new code to that address first.");
  }
  if (new Date(challenge.expiresAt).getTime() < Date.now()) {
    throw new Error("That code has expired. Send a new one.");
  }
  if (challenge.attempts >= DOMAIN_CODE_MAX_ATTEMPTS) {
    throw new Error("Too many incorrect codes. Send a new one.");
  }
  if (!domainCodesMatch(challenge.codeHash, hashDomainCode(email, code))) {
    challenge.attempts += 1;
    saveGraphState(state);
    await syncGraphRecordToNeo4j("emailChallenges", challenge);
    throw new Error("That code does not match. Check the email and try again.");
  }

  const user = state.users.find((item) => item.id === input.user.id);
  if (!user) throw new Error("User account not found.");
  user.inboxVerifiedEmails = Array.from(
    new Set([...(user.inboxVerifiedEmails || []), email]),
  );
  user.verifiedEmails = Array.from(
    new Set([...(user.verifiedEmails || []), user.email.toLowerCase(), email]),
  );
  user.workEmail = email;
  state.emailChallenges = state.emailChallenges.filter(
    (item) => item.id !== id,
  );
  saveGraphState(state);
  await syncUserToNeo4j(user);
  await deleteGraphRecordFromNeo4j("emailChallenges", id);
  return { email, domain: challenge.domain };
}

export async function createOrganization(input: {
  owner: WorkUser;
  name: string;
  description?: string;
  allowedDomain?: string;
  allowedGithubOrg?: string;
  domainJoinPolicy?: DomainJoinPolicy;
  starterTeams?: Array<{
    name: string;
    description?: string;
    defaultTools?: ToolKey[];
    includeOwner?: boolean;
  }>;
}): Promise<{ organization: Organization; teams: Team[] }> {
  const state = loadGraphState();
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error("Organisation name is required.");
  }

  const now = new Date().toISOString();
  const orgId = `org-${crypto.randomUUID().slice(0, 8)}`;
  const ownerMember: OrgMember = {
    userId: input.owner.id,
    email: input.owner.workEmail || input.owner.email,
    name: input.owner.name,
    orgRole: "owner",
    jobTitle: input.owner.role,
    department: input.owner.department,
    joinedAt: now,
  };

  let cleanDomain: string | undefined;
  if (input.allowedDomain !== undefined && input.allowedDomain.trim()) {
    cleanDomain = assertOwnerCanClaimDomain(input.owner, input.allowedDomain);
  } else if (input.allowedDomain === undefined) {
    const proven = extractVerifiedWorkDomainsForUser(input.owner)[0];
    cleanDomain = proven || undefined;
  }

  const cleanGithubOrg = normalizeGithubOrgHandle(input.allowedGithubOrg);

  const organization: Organization = {
    id: orgId,
    name: cleanName,
    slug: `${slugify(cleanName)}-${orgId.slice(-4)}`,
    description: input.description?.trim() || "",
    allowedDomain: cleanDomain,
    allowedGithubOrg: cleanGithubOrg,
    domainJoinPolicy:
      input.domainJoinPolicy ||
      (cleanDomain || cleanGithubOrg ? "auto_join" : "invite_only"),
    inviteCode: `join_${crypto.randomBytes(6).toString("hex")}`,
    ownerId: input.owner.id,
    members: [ownerMember],
    createdAt: now,
    updatedAt: now,
  };

  state.organizations.unshift(organization);

  const createdTeams: Team[] = [];
  const seenTeamNames = new Set<string>();
  for (const st of input.starterTeams || []) {
    const tName = st.name.trim();
    if (!tName || seenTeamNames.has(tName.toLowerCase())) continue;
    seenTeamNames.add(tName.toLowerCase());

    const shouldAddOwner =
      st.includeOwner !== undefined
        ? st.includeOwner
        : tName.toLowerCase() === input.owner.department.toLowerCase();

    const team: Team = {
      id: `team-${crypto.randomUUID().slice(0, 8)}`,
      orgId,
      name: tName,
      slug: slugify(tName),
      description: st.description?.trim() || `${tName} team`,
      defaultTools: st.defaultTools || [],
      memberUserIds: shouldAddOwner ? [input.owner.id] : [],
      leadUserId: shouldAddOwner ? input.owner.id : undefined,
      createdAt: now,
    };
    state.teams.push(team);
    createdTeams.push(team);
  }

  // Ensure owner belongs to at least the first team if one was created
  if (
    createdTeams.length > 0 &&
    !createdTeams.some((t) => t.memberUserIds.includes(input.owner.id))
  ) {
    createdTeams[0].memberUserIds.push(input.owner.id);
    createdTeams[0].leadUserId = input.owner.id;
  }

  const userRecord = state.users.find((u) => u.id === input.owner.id);
  if (userRecord) {
    placeUserInOrg(userRecord, orgId);
  }

  saveGraphState(state);
  await syncOrganizationToNeo4j(organization);
  for (const tm of createdTeams) {
    await syncTeamToNeo4j(tm);
  }
  if (userRecord) {
    await syncUserToNeo4j(userRecord);
  }

  return { organization, teams: createdTeams };
}

export async function updateOrganization(input: {
  orgId: string;
  actor: WorkUser;
  name?: string;
  description?: string;
  allowedDomain?: string;
  allowedGithubOrg?: string;
  domainJoinPolicy?: DomainJoinPolicy;
  inviteCodeEnabled?: boolean;
  regenerateInviteCode?: boolean;
  branding?: OrgBranding | null;
}): Promise<Organization> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const role = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (role !== "owner" && role !== "admin") {
    throw new Error("Only organisation owners or admins can update settings.");
  }

  if (input.name !== undefined && input.name.trim()) {
    org.name = input.name.trim();
  }
  if (input.description !== undefined) {
    org.description = input.description.trim();
  }
  if (input.allowedDomain !== undefined) {
    const rawDomain = input.allowedDomain.trim();
    if (!rawDomain) {
      org.allowedDomain = undefined;
    } else {
      const parsed = parseCompanyMail(rawDomain);
      if (!parsed.ok) {
        throw new Error(companyMailError(parsed.reason));
      }
      const currentDomain = org.allowedDomain?.trim().toLowerCase() || "";
      if (parsed.domain !== currentDomain) {
        org.allowedDomain = assertOwnerCanClaimDomain(input.actor, rawDomain);
      }
    }
  }
  if (input.allowedGithubOrg !== undefined) {
    org.allowedGithubOrg = normalizeGithubOrgHandle(input.allowedGithubOrg);
  }
  if (input.domainJoinPolicy !== undefined) {
    org.domainJoinPolicy = input.domainJoinPolicy;
  }
  org.inviteCode = nextInviteCode({
    inviteCode: org.inviteCode,
    inviteCodeEnabled: org.inviteCodeEnabled,
    enable: input.inviteCodeEnabled,
    regenerate: input.regenerateInviteCode,
    mint: () => `join_${crypto.randomBytes(6).toString("hex")}`,
  });
  delete org.inviteCodeEnabled;
  if (input.branding !== undefined) {
    org.branding =
      input.branding === null
        ? undefined
        : sanitizeOrgBranding(input.branding) || undefined;
  }
  org.updatedAt = new Date().toISOString();

  saveGraphState(state);
  await syncOrganizationToNeo4j(org);
  return org;
}

/**
 * @notice Drops organisation domains that are personal, malformed, or have no member mailbox on them.
 * A sign-in address already on that domain is recorded as proven so the existing org keeps working.
 */
export async function repairContradictoryOrgDomains(): Promise<{
  cleared: string[];
  normalized: string[];
  recordedMailboxes: string[];
  challengesRemoved: number;
}> {
  await ensureGraphHydrated(true);
  const state = loadGraphState();
  const cleared: string[] = [];
  const normalized: string[] = [];
  const recordedMailboxes: string[] = [];
  const changedOrgIds = new Set<string>();
  const changedUserIds = new Set<string>();

  for (const org of state.organizations) {
    const raw = org.allowedDomain?.trim() || "";
    if (!raw) continue;
    const parsed = parseCompanyMail(raw);
    if (!parsed.ok) {
      org.allowedDomain = undefined;
      if (!org.allowedGithubOrg) org.domainJoinPolicy = "invite_only";
      org.updatedAt = new Date().toISOString();
      cleared.push(`${org.id} ${org.name}: removed ${raw}`);
      changedOrgIds.add(org.id);
      continue;
    }

    if (org.allowedDomain !== parsed.domain) {
      normalized.push(`${org.id} ${org.name}: ${raw} -> ${parsed.domain}`);
      org.allowedDomain = parsed.domain;
      org.updatedAt = new Date().toISOString();
      changedOrgIds.add(org.id);
    }

    const members = state.users.filter(
      (user) =>
        user.id === org.ownerId ||
        org.members.some((member) => member.userId === user.id),
    );
    const accountMatch = members.some(
      (user) =>
        userHasProvenDomain(user, parsed.domain) ||
        emailDomain(user.email) === parsed.domain,
    );
    if (!accountMatch) {
      org.allowedDomain = undefined;
      if (!org.allowedGithubOrg) org.domainJoinPolicy = "invite_only";
      org.updatedAt = new Date().toISOString();
      cleared.push(
        `${org.id} ${org.name}: removed @${parsed.domain} because no sign-in address is on that domain`,
      );
      changedOrgIds.add(org.id);
      continue;
    }

    for (const user of members) {
      if (emailDomain(user.email) !== parsed.domain) continue;
      const mailbox = user.email.trim().toLowerCase();
      if ((user.inboxVerifiedEmails || []).includes(mailbox)) continue;
      user.inboxVerifiedEmails = Array.from(
        new Set([...(user.inboxVerifiedEmails || []), mailbox]),
      );
      user.verifiedEmails = Array.from(
        new Set([...(user.verifiedEmails || []), mailbox]),
      );
      recordedMailboxes.push(`${user.id} ${mailbox}`);
      changedUserIds.add(user.id);
    }
  }

  const removedChallenges = state.emailChallenges.filter((challenge) => {
    const mailbox = parseCompanyMail(challenge.email);
    const domain = parseCompanyMail(challenge.domain);
    return (
      !mailbox.ok ||
      !mailbox.mailbox ||
      !domain.ok ||
      mailbox.domain !== domain.domain ||
      mailbox.domain !== challenge.domain
    );
  });
  if (removedChallenges.length > 0) {
    const removedIds = new Set(removedChallenges.map((item) => item.id));
    state.emailChallenges = state.emailChallenges.filter(
      (item) => !removedIds.has(item.id),
    );
  }

  if (
    changedOrgIds.size > 0 ||
    changedUserIds.size > 0 ||
    removedChallenges.length > 0
  ) {
    saveGraphState(state);
  }
  for (const org of state.organizations) {
    if (changedOrgIds.has(org.id)) await syncOrganizationToNeo4j(org);
  }
  for (const user of state.users) {
    if (changedUserIds.has(user.id)) await syncUserToNeo4j(user);
  }
  for (const challenge of removedChallenges) {
    await deleteGraphRecordFromNeo4j("emailChallenges", challenge.id);
  }

  return {
    cleared,
    normalized,
    recordedMailboxes,
    challengesRemoved: removedChallenges.length,
  };
}

/**
 * @notice Finds existing organisations matching the user's verified work email domains (@company.com) OR verified GitHub org memberships.
 */
export function discoverOrganizationsForUser(user: WorkUser) {
  const state = loadGraphState();
  const verifiedDomains = extractVerifiedWorkDomainsForUser(user);
  const explicitWorkDomain =
    user.workEmail &&
    provenWorkEmails(user).includes(user.workEmail.trim().toLowerCase())
      ? extractWorkEmailDomain(user.workEmail)
      : null;
  const workDomain = explicitWorkDomain || verifiedDomains[0] || null;
  const userGhOrgs = (
    user.connections?.github?.orgs?.length
      ? user.connections.github.orgs
      : user.githubOrgs || []
  ).map((o) => o.trim());
  const userGhOrgsLower = new Set(userGhOrgs.map((o) => o.toLowerCase()));
  const personalGhLoginLower = (
    user.connections?.github?.username ||
    user.githubUsername ||
    ""
  ).toLowerCase();

  const domainMatchedOrgs: Array<{
    id: string;
    name: string;
    slug: string;
    description: string;
    allowedDomain?: string;
    allowedGithubOrg?: string;
    matchSource: "email_domain" | "github_org";
    matchedValue: string;
    domainJoinPolicy: DomainJoinPolicy;
    memberCount: number;
    teams: Array<{ id: string; name: string }>;
    hasPendingRequest: boolean;
  }> = [];

  for (const org of state.organizations) {
    const alreadyMember = Boolean(getOrgRoleForUser(org, user.id, user.email));
    if (alreadyMember) continue;

    const configuredPolicy = org.domainJoinPolicy || "auto_join";
    if (configuredPolicy === "invite_only") continue;

    const orgDom = org.allowedDomain?.trim().toLowerCase();
    const orgGh = org.allowedGithubOrg?.trim().toLowerCase();

    let matchSource: "email_domain" | "github_org" | null = null;
    let matchedValue = "";
    let effectivePolicy: DomainJoinPolicy = configuredPolicy;

    if (orgDom && verifiedDomains.includes(orgDom)) {
      matchSource = "email_domain";
      matchedValue = `@${orgDom}`;
    } else if (orgGh && userGhOrgsLower.has(orgGh)) {
      matchSource = "github_org";
      matchedValue = org.allowedGithubOrg || orgGh;
    } else if (userGhOrgsLower.size > 0) {
      // Infer GitHub org connection from org cards or org members' verified GitHub orgs (surfaces as request_approval)
      const inferredOrgHandles = new Set<string>();
      for (const card of state.cards) {
        if (card.orgId !== org.id) continue;
        for (const bm of card.bookmarks || []) {
          if (bm.toolKey === "github" && bm.target.includes("/")) {
            const owner = bm.target.split("/")[0].trim().toLowerCase();
            if (owner && owner !== personalGhLoginLower) {
              inferredOrgHandles.add(owner);
            }
          }
        }
        for (const conn of card.toolConnectors || []) {
          if (conn.toolKey === "github") {
            for (const res of conn.resources || []) {
              if (res.includes("/")) {
                const owner = res.split("/")[0].trim().toLowerCase();
                if (owner && owner !== personalGhLoginLower) {
                  inferredOrgHandles.add(owner);
                }
              }
            }
          }
        }
      }
      for (const m of org.members) {
        const memberUser = state.users.find((u) => u.id === m.userId);
        const memberOrgs = memberUser?.connections?.github?.orgs?.length
          ? memberUser.connections.github.orgs
          : memberUser?.githubOrgs || [];
        for (const mo of memberOrgs) {
          const lower = mo.trim().toLowerCase();
          if (lower && lower !== personalGhLoginLower) {
            inferredOrgHandles.add(lower);
          }
        }
      }

      const matchedInferred = userGhOrgs.find((ug) =>
        inferredOrgHandles.has(ug.toLowerCase()),
      );
      if (matchedInferred) {
        matchSource = "github_org";
        matchedValue = matchedInferred;
        effectivePolicy = "request_approval";
      }
    }

    if (!matchSource) continue;

    const teams = state.teams
      .filter((t) => t.orgId === org.id)
      .map((t) => ({ id: t.id, name: t.name }));
    const pendingReq = state.orgJoinRequests.find(
      (r) =>
        r.orgId === org.id && r.userId === user.id && r.status === "pending",
    );

    domainMatchedOrgs.push({
      id: org.id,
      name: org.name,
      slug: org.slug,
      description: org.description,
      allowedDomain: org.allowedDomain,
      allowedGithubOrg: org.allowedGithubOrg,
      matchSource,
      matchedValue,
      domainJoinPolicy: effectivePolicy,
      memberCount: org.members.length,
      teams,
      hasPendingRequest: Boolean(pendingReq),
    });
  }

  const myPendingJoinRequests = state.orgJoinRequests.filter(
    (r) => r.userId === user.id && r.status === "pending",
  );

  return {
    workDomain,
    githubOrgs: userGhOrgs,
    domainMatchedOrgs,
    myPendingJoinRequests,
  };
}

export async function joinOrganizationByDomain(input: {
  orgId: string;
  user: WorkUser;
  teamId?: string;
}): Promise<Organization> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const verifiedDomains = extractVerifiedWorkDomainsForUser(input.user);
  const orgDomain = org.allowedDomain?.trim().toLowerCase();
  const domainMatches = Boolean(
    orgDomain && verifiedDomains.includes(orgDomain),
  );

  const orgGithubOrg = org.allowedGithubOrg?.trim().toLowerCase();
  let githubOrgMatches = false;
  if (orgGithubOrg) {
    const cachedOrgs = (
      input.user.connections?.github?.orgs ||
      input.user.githubOrgs ||
      []
    ).map((o) => o.trim().toLowerCase());

    if (cachedOrgs.includes(orgGithubOrg)) {
      githubOrgMatches = true;
    } else {
      const ghToken = getGithubAccessToken(input.user);
      if (ghToken) {
        const liveOrgs = await listUserGitHubOrgs(ghToken);
        if (liveOrgs.some((o) => o.toLowerCase() === orgGithubOrg)) {
          githubOrgMatches = true;
          const userRec = state.users.find((u) => u.id === input.user.id);
          if (userRec) {
            if (userRec.connections?.github) {
              userRec.connections.github.orgs = liveOrgs;
              delete userRec.githubOrgs;
            } else {
              userRec.githubOrgs = liveOrgs;
            }
          }
        }
      }
    }
  }

  if (!domainMatches && !githubOrgMatches) {
    throw new Error(
      orgGithubOrg
        ? `Your account must match @${orgDomain || "your company domain"} or belong to the @${org.allowedGithubOrg} GitHub organisation.`
        : "Your email domain does not match this organisation's verified domain.",
    );
  }

  const policy = org.domainJoinPolicy || "auto_join";
  if (policy !== "auto_join") {
    throw new Error(
      "This organisation requires admin approval. Submit a join request instead.",
    );
  }

  const now = new Date().toISOString();
  if (!getOrgRoleForUser(org, input.user.id, input.user.email)) {
    org.members.push({
      userId: input.user.id,
      email: input.user.workEmail || input.user.email,
      name: input.user.name,
      orgRole: "member",
      jobTitle: input.user.role,
      department: input.user.department,
      joinedAt: now,
    });
    org.updatedAt = now;
  }

  const orgTeams = state.teams.filter((t) => t.orgId === org.id);
  const targetTeam =
    (input.teamId ? orgTeams.find((t) => t.id === input.teamId) : undefined) ||
    orgTeams.find(
      (t) => t.name.toLowerCase() === input.user.department.toLowerCase(),
    );

  if (targetTeam && !targetTeam.memberUserIds.includes(input.user.id)) {
    targetTeam.memberUserIds.push(input.user.id);
    await syncTeamToNeo4j(targetTeam);
  }

  const userRecord = state.users.find((u) => u.id === input.user.id);
  if (userRecord) {
    placeUserInOrg(userRecord, org.id);
    await syncUserToNeo4j(userRecord);
  }

  saveGraphState(state);
  await syncOrganizationToNeo4j(org);
  return org;
}

export async function joinOrganizationByCodeOrInvite(input: {
  codeOrUrl: string;
  user: WorkUser;
}): Promise<Organization> {
  const state = loadGraphState();
  const raw = input.codeOrUrl.trim();
  if (!raw) throw new Error("Paste an invite link or invite code.");

  // Extract token if user pasted a full URL like https://.../invite/org/tcs_org_xxx or ?code=join_xxx
  const urlMatch = raw.match(/\/invite\/org\/([a-zA-Z0-9_-]+)/);
  const codeParamMatch = raw.match(/[?&]code=([a-zA-Z0-9_-]+)/);
  const token = urlMatch?.[1] || codeParamMatch?.[1] || raw;

  // 1. Check personal email-bound OrgInvitation tokens
  const personalInvite = state.orgInvitations.find(
    (i) => i.token === token || i.id === token,
  );
  if (personalInvite) {
    const res = await acceptOrgInvitation({
      tokenOrId: personalInvite.token,
      user: input.user,
    });
    return res.organization;
  }

  // 2. Check workspace-level shareable inviteCode
  const org = state.organizations.find(
    (o) => readableInviteCode(o) === token,
  );
  if (!org) {
    throw new Error("Invalid or disabled invite code / link.");
  }

  const now = new Date().toISOString();
  if (!getOrgRoleForUser(org, input.user.id, input.user.email)) {
    org.members.push({
      userId: input.user.id,
      email: input.user.email,
      name: input.user.name,
      orgRole: "member",
      jobTitle: input.user.role,
      department: input.user.department,
      joinedAt: now,
    });
    org.updatedAt = now;
  }

  const matchingTeam = state.teams.find(
    (t) =>
      t.orgId === org.id &&
      t.name.toLowerCase() === input.user.department.toLowerCase(),
  );
  if (matchingTeam && !matchingTeam.memberUserIds.includes(input.user.id)) {
    matchingTeam.memberUserIds.push(input.user.id);
    await syncTeamToNeo4j(matchingTeam);
  }

  const userRecord = state.users.find((u) => u.id === input.user.id);
  if (userRecord) {
    placeUserInOrg(userRecord, org.id);
    await syncUserToNeo4j(userRecord);
  }

  saveGraphState(state);
  await syncOrganizationToNeo4j(org);
  return org;
}

export function requestToJoinOrganization(input: {
  orgQuery: string;
  user: WorkUser;
}): OrgJoinRequest {
  const state = loadGraphState();
  const q = input.orgQuery
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .toLowerCase();
  if (!q) {
    throw new Error("Enter an organisation name, slug, GitHub org, or domain.");
  }

  const org = state.organizations.find(
    (o) =>
      o.id.toLowerCase() === q ||
      o.slug.toLowerCase() === q ||
      o.name.toLowerCase() === q ||
      o.allowedDomain?.toLowerCase() === q ||
      o.allowedGithubOrg?.toLowerCase() === q,
  );

  if (!org) {
    throw new Error(
      `No existing organisation found matching "${input.orgQuery.trim()}". Ask your org admin for an invite link, or create the organisation.`,
    );
  }

  if (getOrgRoleForUser(org, input.user.id, input.user.email)) {
    throw new Error(`You are already a member of ${org.name}.`);
  }

  const existing = state.orgJoinRequests.find(
    (r) =>
      r.orgId === org.id &&
      r.userId === input.user.id &&
      r.status === "pending",
  );
  if (existing) return existing;

  const reqItem: OrgJoinRequest = {
    id: `joinreq-${crypto.randomUUID().slice(0, 8)}`,
    orgId: org.id,
    orgName: org.name,
    userId: input.user.id,
    userEmail: input.user.workEmail || input.user.email,
    userName: input.user.name,
    userRole: input.user.role,
    userDepartment: input.user.department,
    status: "pending",
    createdAt: new Date().toISOString(),
  };

  state.orgJoinRequests.unshift(reqItem);
  saveGraphState(state);
  void syncGraphRecordToNeo4j("orgJoinRequests", reqItem);
  return reqItem;
}

export async function reviewOrgJoinRequest(input: {
  orgId: string;
  requestId: string;
  action: "approve" | "decline";
  actor: WorkUser;
}): Promise<{ joinRequest: OrgJoinRequest; organization: Organization }> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const role = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (role !== "owner" && role !== "admin") {
    throw new Error("Only organisation owners or admins can review requests.");
  }

  const reqItem = state.orgJoinRequests.find(
    (r) => r.id === input.requestId && r.orgId === org.id,
  );
  if (!reqItem) throw new Error("Join request not found.");

  if (input.action === "decline") {
    reqItem.status = transitionJoinRequest(reqItem.status, "decline");
    saveGraphState(state);
    await syncGraphRecordToNeo4j("orgJoinRequests", reqItem);
    return { joinRequest: reqItem, organization: org };
  }

  reqItem.status = transitionJoinRequest(reqItem.status, "approve");
  await syncGraphRecordToNeo4j("orgJoinRequests", reqItem);
  const now = new Date().toISOString();

  if (!getOrgRoleForUser(org, reqItem.userId, reqItem.userEmail)) {
    org.members.push({
      userId: reqItem.userId,
      email: reqItem.userEmail,
      name: reqItem.userName,
      orgRole: "member",
      jobTitle: reqItem.userRole,
      department: reqItem.userDepartment,
      joinedAt: now,
    });
    org.updatedAt = now;
  }

  const matchingTeam = state.teams.find(
    (t) =>
      t.orgId === org.id &&
      t.name.toLowerCase() === reqItem.userDepartment.toLowerCase(),
  );
  if (matchingTeam && !matchingTeam.memberUserIds.includes(reqItem.userId)) {
    matchingTeam.memberUserIds.push(reqItem.userId);
    await syncTeamToNeo4j(matchingTeam);
  }

  const targetUser = state.users.find((u) => u.id === reqItem.userId);
  if (targetUser && !targetUser.activeOrgId) {
    placeUserInOrg(targetUser, org.id);
    await syncUserToNeo4j(targetUser);
  }

  saveGraphState(state);
  await syncOrganizationToNeo4j(org);
  return { joinRequest: reqItem, organization: org };
}

export async function setActiveOrganizationForUser(
  userId: string,
  orgId: string,
): Promise<WorkUser> {
  const state = loadGraphState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) throw new Error("User not found.");

  const org = state.organizations.find((o) => o.id === orgId);
  if (!org || !getOrgRoleForUser(org, user.id, user.email)) {
    throw new Error("You are not a member of that organisation.");
  }

  placeUserInOrg(user, org.id);
  saveGraphState(state);
  await syncUserToNeo4j(user);
  return user;
}

export function getOrganizationDetailsForUser(
  orgId: string,
  userId: string,
  userEmail?: string,
) {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === orgId);
  if (!org) return null;

  const myRole = getOrgRoleForUser(org, userId, userEmail);
  if (!myRole) return null;

  const teams = state.teams.filter((t) => t.orgId === org.id);
  const orgInvitations = state.orgInvitations.filter(
    (inv) => inv.orgId === org.id && inv.status !== "revoked",
  );
  const joinRequests = state.orgJoinRequests.filter(
    (r) => r.orgId === org.id && r.status === "pending",
  );
  const orgCards = state.cards.filter((c) => c.orgId === org.id);

  const liveOrg = organizationWithLiveMembers(org, state.users);
  const visibleCode = readableInviteCode(liveOrg) || undefined;
  return {
    organization: {
      ...liveOrg,
      inviteCode: visibleCode,
      inviteCodeEnabled: undefined,
    },
    myRole,
    teams,
    orgInvitations:
      myRole === "owner" || myRole === "admin" ? orgInvitations : [],
    joinRequests: myRole === "owner" || myRole === "admin" ? joinRequests : [],
    cardCount: orgCards.length,
  };
}

export async function createTeam(input: {
  orgId: string;
  actor: WorkUser;
  name: string;
  description?: string;
  defaultTools?: ToolKey[];
  memberUserIds?: string[];
  leadUserId?: string;
}): Promise<Team> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const role = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (!role) {
    throw new Error("You must belong to this organisation to create a team.");
  }

  const cleanName = input.name.trim();
  if (!cleanName) throw new Error("Team name is required.");

  const validOrgUserIds = new Set(org.members.map((m) => m.userId));
  const members = Array.from(
    new Set(
      (input.memberUserIds || [input.actor.id]).filter((id) =>
        validOrgUserIds.has(id),
      ),
    ),
  );

  const team: Team = {
    id: `team-${crypto.randomUUID().slice(0, 8)}`,
    orgId: org.id,
    name: cleanName,
    slug: slugify(cleanName),
    description: input.description?.trim() || "",
    defaultTools: input.defaultTools || [],
    memberUserIds: members,
    leadUserId:
      input.leadUserId && validOrgUserIds.has(input.leadUserId)
        ? input.leadUserId
        : input.actor.id,
    createdAt: new Date().toISOString(),
  };

  state.teams.push(team);
  saveGraphState(state);
  await syncTeamToNeo4j(team);
  return team;
}

export async function updateTeam(input: {
  orgId: string;
  teamId: string;
  actor: WorkUser;
  name?: string;
  description?: string;
  defaultTools?: ToolKey[];
  memberUserIds?: string[];
  leadUserId?: string;
}): Promise<Team> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const team = state.teams.find(
    (t) => t.id === input.teamId && t.orgId === org.id,
  );
  if (!team) throw new Error("Team not found.");

  const role = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (
    role !== "owner" &&
    role !== "admin" &&
    team.leadUserId !== input.actor.id
  ) {
    throw new Error(
      "Only organisation admins or the team lead can edit this team.",
    );
  }

  const validOrgUserIds = new Set(org.members.map((m) => m.userId));

  if (input.name !== undefined && input.name.trim()) {
    team.name = input.name.trim();
    team.slug = slugify(team.name);
    // Update teamName label on linked cards
    for (const card of state.cards) {
      if (card.teamId === team.id) {
        card.teamName = team.name;
      }
    }
  }
  if (input.description !== undefined) {
    team.description = input.description.trim();
  }
  if (input.defaultTools !== undefined) {
    team.defaultTools = input.defaultTools;
  }
  if (input.memberUserIds !== undefined) {
    team.memberUserIds = Array.from(
      new Set(input.memberUserIds.filter((id) => validOrgUserIds.has(id))),
    );
  }
  if (input.leadUserId !== undefined) {
    team.leadUserId =
      input.leadUserId && validOrgUserIds.has(input.leadUserId)
        ? input.leadUserId
        : undefined;
  }

  saveGraphState(state);
  await syncTeamToNeo4j(team);
  return team;
}

export async function deleteTeam(input: {
  orgId: string;
  teamId: string;
  actor: WorkUser;
}): Promise<void> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const role = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (role !== "owner" && role !== "admin") {
    throw new Error("Only organisation owners or admins can delete a team.");
  }

  state.teams = state.teams.filter(
    (t) => !(t.id === input.teamId && t.orgId === org.id),
  );
  for (const card of state.cards) {
    if (card.teamId === input.teamId) {
      card.teamId = undefined;
      card.teamName = undefined;
    }
  }

  saveGraphState(state);
  await deleteGraphRecordFromNeo4j("teams", input.teamId);
  await withNeo4jSession(async (session) => {
    await session.run("MATCH (tm:Team {id: $id}) DETACH DELETE tm", {
      id: input.teamId,
    });
  });
}

export async function createOrgInvitation(input: {
  orgId: string;
  actor: WorkUser;
  invitedEmail: string;
  invitedName?: string;
  orgRole?: OrgRole;
  teamIds?: string[];
}): Promise<OrgInvitation> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const actorRole = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (actorRole !== "owner" && actorRole !== "admin") {
    throw new Error("Only organisation owners or admins can invite members.");
  }

  const normEmail = input.invitedEmail.trim().toLowerCase();
  if (!normEmail || !normEmail.includes("@")) {
    throw new Error("Enter a valid coworker email address.");
  }

  if (org.members.some((m) => m.email.toLowerCase() === normEmail)) {
    throw new Error(`${normEmail} is already a member of ${org.name}.`);
  }

  const validTeamIds = new Set(
    state.teams.filter((t) => t.orgId === org.id).map((t) => t.id),
  );
  const cleanTeamIds = (input.teamIds || []).filter((id) =>
    validTeamIds.has(id),
  );

  const existing = state.orgInvitations.find(
    (inv) =>
      inv.orgId === org.id &&
      inv.invitedEmail.toLowerCase() === normEmail &&
      inv.status === "pending",
  );
  if (existing) {
    existing.invitedName = input.invitedName?.trim() || existing.invitedName;
    existing.orgRole = input.orgRole === "admin" ? "admin" : "member";
    existing.teamIds = cleanTeamIds;
    saveGraphState(state);
    await syncGraphRecordToNeo4j("orgInvitations", existing);
    return existing;
  }

  const inv: OrgInvitation = {
    id: `orginv-${crypto.randomUUID().slice(0, 8)}`,
    token: `tcs_org_${crypto.randomBytes(12).toString("hex")}`,
    orgId: org.id,
    orgName: org.name,
    invitedEmail: normEmail,
    invitedName: input.invitedName?.trim(),
    orgRole: input.orgRole === "admin" ? "admin" : "member",
    teamIds: cleanTeamIds,
    invitedByUserId: input.actor.id,
    invitedByName: input.actor.name,
    status: "pending",
    createdAt: new Date().toISOString(),
  };

  state.orgInvitations.unshift(inv);
  saveGraphState(state);
  await syncGraphRecordToNeo4j("orgInvitations", inv);
  return inv;
}

export function listPendingOrgInvitationsForEmail(
  email: string,
  extraEmails?: string[],
): OrgInvitation[] {
  const state = loadGraphState();
  const candidates = new Set(
    [email, ...(extraEmails || [])]
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
  return state.orgInvitations.filter(
    (inv) =>
      candidates.has(inv.invitedEmail.toLowerCase()) &&
      inv.status === "pending",
  );
}

export function getOrganizationByShareCode(code: string): {
  organization?: Organization;
  teams: Team[];
} {
  const state = loadGraphState();
  const org = state.organizations.find((o) => readableInviteCode(o) === code);
  if (!org) return { teams: [] };
  const teams = state.teams.filter((t) => t.orgId === org.id);
  return { organization: org, teams };
}

export function getOrgInvitationByToken(token: string): {
  invitation?: OrgInvitation;
  organization?: Organization;
  teams: Team[];
} {
  const state = loadGraphState();
  const invitation = state.orgInvitations.find(
    (i) => i.token === token || i.id === token,
  );
  if (!invitation) return { teams: [] };
  const organization = state.organizations.find(
    (o) => o.id === invitation.orgId,
  );
  const teams = state.teams.filter(
    (t) => t.orgId === invitation.orgId && invitation.teamIds.includes(t.id),
  );
  return { invitation, organization, teams };
}

export async function acceptOrgInvitation(input: {
  tokenOrId: string;
  user: WorkUser;
}): Promise<{ invitation: OrgInvitation; organization: Organization }> {
  const state = loadGraphState();
  const inv = state.orgInvitations.find(
    (i) => i.token === input.tokenOrId || i.id === input.tokenOrId,
  );
  if (!inv) throw new Error("Organisation invitation not found.");
  if (inv.status === "revoked") {
    throw new Error("This invitation was revoked.");
  }

  const verifiedForUser = getVerifiedEmailsForUser(input.user);
  if (!verifiedForUser.includes(inv.invitedEmail.toLowerCase())) {
    throw new Error(
      `This invitation was sent to ${inv.invitedEmail}. You are signed in as ${input.user.email}.`,
    );
  }

  const org = state.organizations.find((o) => o.id === inv.orgId);
  if (!org) throw new Error("Organisation no longer exists.");

  const now = new Date().toISOString();
  if (!org.members.some((m) => m.userId === input.user.id)) {
    org.members.push({
      userId: input.user.id,
      email: input.user.email,
      name: input.user.name,
      orgRole: inv.orgRole,
      jobTitle: input.user.role,
      department: input.user.department,
      joinedAt: now,
    });
    org.updatedAt = now;
  }

  const updatedTeams: Team[] = [];
  for (const tid of inv.teamIds) {
    const team = state.teams.find((t) => t.id === tid && t.orgId === org.id);
    if (team && !team.memberUserIds.includes(input.user.id)) {
      team.memberUserIds.push(input.user.id);
      updatedTeams.push(team);
    }
  }

  commitInvitationPhase(inv, "accept");

  const userRecord = state.users.find((u) => u.id === input.user.id);
  if (userRecord) {
    placeUserInOrg(userRecord, org.id);
  }

  saveGraphState(state);
  await syncGraphRecordToNeo4j("orgInvitations", inv);
  await syncOrganizationToNeo4j(org);
  for (const tm of updatedTeams) {
    await syncTeamToNeo4j(tm);
  }
  if (userRecord) {
    await syncUserToNeo4j(userRecord);
  }

  return { invitation: inv, organization: org };
}

export async function revokeOrgInvitation(input: {
  orgId: string;
  invitationId: string;
  actor: WorkUser;
}): Promise<OrgInvitation> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const role = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (role !== "owner" && role !== "admin") {
    throw new Error("Only organisation owners or admins can revoke invites.");
  }

  const inv = state.orgInvitations.find(
    (i) => i.id === input.invitationId && i.orgId === org.id,
  );
  if (!inv) throw new Error("Invitation not found.");

  commitInvitationPhase(inv, "revoke");
  saveGraphState(state);
  await syncGraphRecordToNeo4j("orgInvitations", inv);
  return inv;
}

export async function updateOrgMemberRole(input: {
  orgId: string;
  targetUserId: string;
  newRole: OrgRole;
  actor: WorkUser;
}): Promise<Organization> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const actorRole = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (actorRole !== "owner" && actorRole !== "admin") {
    throw new Error("Only organisation owners or admins can change roles.");
  }

  const target = org.members.find((m) => m.userId === input.targetUserId);
  if (!target) throw new Error("Member not found.");
  if (target.orgRole === "owner" && actorRole !== "owner") {
    throw new Error("Only an owner can modify another owner's role.");
  }

  target.orgRole = input.newRole;
  org.updatedAt = new Date().toISOString();
  saveGraphState(state);
  await syncOrganizationToNeo4j(org);
  return org;
}

export async function removeOrgMember(input: {
  orgId: string;
  targetUserId: string;
  actor: WorkUser;
}): Promise<Organization> {
  const state = loadGraphState();
  const org = state.organizations.find((o) => o.id === input.orgId);
  if (!org) throw new Error("Organisation not found.");

  const actorRole = getOrgRoleForUser(org, input.actor.id, input.actor.email);
  if (actorRole !== "owner" && actorRole !== "admin") {
    throw new Error("Only organisation owners or admins can remove members.");
  }

  const target = org.members.find((m) => m.userId === input.targetUserId);
  if (!target) throw new Error("Member not found.");
  if (target.userId === org.ownerId) {
    throw new Error("The primary organisation owner cannot be removed.");
  }

  org.members = org.members.filter((m) => m.userId !== input.targetUserId);
  org.updatedAt = new Date().toISOString();

  for (const team of state.teams) {
    if (team.orgId === org.id) {
      team.memberUserIds = team.memberUserIds.filter(
        (id) => id !== input.targetUserId,
      );
      if (team.leadUserId === input.targetUserId) {
        team.leadUserId = undefined;
      }
    }
  }

  const removedUser = state.users.find((u) => u.id === input.targetUserId);
  if (removedUser && removedUser.activeOrgId === org.id) {
    const remaining = listOrganizationsForUser(
      removedUser.id,
      removedUser.email,
    );
    placeUserInOrg(removedUser, remaining[0]?.id);
  }

  saveGraphState(state);
  await syncOrganizationToNeo4j(org);
  return org;
}

// ============================================================================
// Cards, Invitations & Access Control
// ============================================================================

export function isPublishedPublicCard(card: CapabilityCard): boolean {
  return card.visibility === "public";
}

/**
 * @notice Public-safe card payload for anonymous or link-based viewers (no secrets).
 */
export function toPublicCardView(card: CapabilityCard): CapabilityCard {
  const { selfTest: _selfTest, ...rest } = card;
  return {
    ...withoutMcpSecrets(rest),
    ownerEmail: card.ownerEmail,
    contributors: (card.contributors || []).map((c) => ({
      userId: c.userId,
      name: c.name,
      email: c.email,
      department: c.department,
      toolKey: c.toolKey,
      addedAt: c.addedAt,
    })),
  };
}

/**
 * @notice Loads a published public card by id/slug without requiring a session.
 */
export function getPublicCardById(cardId: string): CapabilityCard | null {
  const record = getPublishedCardRecord(cardId);
  return record ? toPublicCardView(record) : null;
}

/**
 * @notice Full published card, including MCP secrets, for server-side chat only.
 */
export function getPublishedCardRecord(cardId: string): CapabilityCard | null {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === cardId || c.slug === cardId);
  if (!card || !isPublishedPublicCard(card)) return null;
  return card;
}

export async function resolvePublishedCardRecord(
  cardId: string,
): Promise<CapabilityCard | null> {
  let card = getPublishedCardRecord(cardId);
  if (card) return card;
  await ensureGraphHydrated(true);
  card = getPublishedCardRecord(cardId);
  if (card) return card;
  await new Promise((r) => setTimeout(r, 400));
  await ensureGraphHydrated(true);
  return getPublishedCardRecord(cardId);
}

export async function resolvePublicCardById(
  cardId: string,
): Promise<CapabilityCard | null> {
  let card = getPublicCardById(cardId);
  if (card) return card;

  await ensureGraphHydrated(true);
  card = getPublicCardById(cardId);
  if (card) return card;

  await new Promise((r) => setTimeout(r, 400));
  await ensureGraphHydrated(true);
  return getPublicCardById(cardId);
}

/**
 * @notice Recent published public cards for light signed-in discovery.
 */
export function listRecentPublicCards(options?: {
  excludeOwnerId?: string;
  excludeOwnerEmails?: string[];
  limit?: number;
}): CapabilityCard[] {
  const state = loadGraphState();
  const limit = options?.limit ?? 12;
  const excludeEmails = new Set(
    (options?.excludeOwnerEmails || []).map((e) => e.trim().toLowerCase()),
  );

  return state.cards
    .filter((c) => {
      if (!isPublishedPublicCard(c)) return false;
      if (options?.excludeOwnerId && c.ownerId === options.excludeOwnerId) {
        return false;
      }
      if (excludeEmails.has(c.ownerEmail.toLowerCase())) return false;
      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, limit)
    .map(toPublicCardView);
}

export function getCardAccessForUser(
  cardId: string,
  userEmail: string,
  userId?: string,
): {
  card?: CapabilityCard;
  allowed: boolean;
  isOwner: boolean;
  canContribute: boolean;
  invitation?: CardInvitation;
} {
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === cardId || c.slug === cardId);
  if (!card) return { allowed: false, isOwner: false, canContribute: false };

  const isPublic = isPublishedPublicCard(card);
  const normEmail = (userEmail || "").trim().toLowerCase();

  if (!normEmail && !userId) {
    return {
      card,
      allowed: isPublic,
      isOwner: false,
      canContribute: false,
    };
  }

  const isOwner =
    (Boolean(userId) && card.ownerId === userId) ||
    card.ownerEmail.toLowerCase() === normEmail;

  const invitation = state.invitations.find(
    (inv) =>
      inv.cardId === card.id &&
      inv.invitedEmail.toLowerCase() === normEmail &&
      inv.status !== "revoked",
  );

  const user =
    (userId ? state.users.find((u) => u.id === userId) : undefined) ||
    state.users.find((u) => u.email.toLowerCase() === normEmail);
  const sharesOrg = Boolean(
    user &&
      card.orgId &&
      (user.activeOrgId === card.orgId ||
        state.organizations.some(
          (org) =>
            org.id === card.orgId &&
            org.members.some(
              (m) =>
                m.userId === user.id ||
                m.email.toLowerCase() === user.email.toLowerCase(),
            ),
        )),
  );
  const onCardTeam = Boolean(
    user &&
      card.teamId &&
      state.teams.some(
        (team) =>
          team.id === card.teamId && team.memberUserIds.includes(user.id),
      ),
  );
  const peer = Boolean(
    user &&
      peerMayUseCard({
        sharesOrg,
        onCardTeam,
        userDepartment: user.department,
        cardDepartment: card.department,
      }),
  );

  const allowed =
    isOwner || invitation?.status === "accepted" || peer || isPublic;
  // Public viewers can read but only authorized teammates contribute.
  const canContribute = isOwner || invitation?.status === "accepted" || peer;
  return { card, allowed, isOwner, canContribute, invitation };
}

/**
 * @notice Card lookup that force-rehydrates from Neo4j when the local serverless
 * instance has not yet seen a just-created card (common right after publish).
 */
export async function resolveCardAccessForUser(
  cardId: string,
  userEmail: string,
  userId?: string,
): Promise<ReturnType<typeof getCardAccessForUser>> {
  let access = getCardAccessForUser(cardId, userEmail, userId);
  if (access.card) return access;

  await ensureGraphHydrated(true);
  access = getCardAccessForUser(cardId, userEmail, userId);
  if (access.card) return access;

  // Brief retry for create → redirect races where GraphRecord write is still
  // committing on another instance.
  await new Promise((r) => setTimeout(r, 400));
  await ensureGraphHydrated(true);
  return getCardAccessForUser(cardId, userEmail, userId);
}

export function getWorkspaceOverviewForUser(
  userEmail: string,
  userId?: string,
) {
  const state = loadGraphState();
  const normEmail = userEmail.trim().toLowerCase();
  const user =
    (userId ? state.users.find((u) => u.id === userId) : undefined) ||
    state.users.find((u) => u.email.toLowerCase() === normEmail);

  const userOrgs = user ? listOrganizationsForUser(user.id, user.email) : [];
  const activeOrg =
    (user?.activeOrgId
      ? userOrgs.find((o) => o.id === user.activeOrgId)
      : undefined) ||
    userOrgs[0] ||
    null;

  const activeTeams = activeOrg
    ? state.teams.filter((t) => t.orgId === activeOrg.id)
    : [];

  const candidateEmails = new Set(
    [normEmail, ...(user ? getVerifiedEmailsForUser(user) : [])]
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );

  const pendingOrgInvitations = listPendingOrgInvitationsForEmail(
    normEmail,
    Array.from(candidateEmails),
  );

  const ownedCards = state.cards.filter((c) => {
    return (
      (Boolean(userId) && c.ownerId === userId) ||
      candidateEmails.has(c.ownerEmail.toLowerCase())
    );
  });

  const acceptedInvitations = state.invitations.filter(
    (inv) =>
      candidateEmails.has(inv.invitedEmail.toLowerCase()) &&
      inv.status === "accepted",
  );

  const pendingInvitations = state.invitations.filter(
    (inv) =>
      candidateEmails.has(inv.invitedEmail.toLowerCase()) &&
      inv.status === "pending",
  );

  const sharedCards = acceptedInvitations
    .map((inv) => {
      const card = state.cards.find((c) => c.id === inv.cardId);
      if (!card) return null;
      if (ownedCards.some((o) => o.id === card.id)) return null;
      if (activeOrg && card.orgId && card.orgId !== activeOrg.id) return null;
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

  const discoverableStubs = activeOrg
    ? state.cards
        .filter(
          (c) =>
            c.orgId === activeOrg.id &&
            c.visibility === "org_stub_requestable" &&
            !accessibleIds.has(c.id),
        )
        .map((c) => ({
          id: c.id,
          title: c.title,
          department: c.teamName || c.department,
          tagline: c.tagline,
          ownerName: c.ownerName,
          ownerEmail: c.ownerEmail,
        }))
    : [];

  const ownedPublicCards = ownedCards.filter(isPublishedPublicCard);
  const recentPublicCards = listRecentPublicCards({
    excludeOwnerId: user?.id,
    excludeOwnerEmails: Array.from(candidateEmails),
    limit: 12,
  });

  const pendingSuggestionCount = state.suggestions.filter(
    (s) => s.status === "pending" && ownedCards.some((o) => o.id === s.cardId),
  ).length;

  const openAccessRequests = state.accessRequests.filter(
    (r) => r.status === "open" && ownedCards.some((o) => o.id === r.cardId),
  );

  return {
    activeOrg,
    organizations: userOrgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      memberCount: o.members.length,
    })),
    teams: activeTeams,
    pendingOrgInvitations,
    ownedCards,
    sharedCards,
    pendingInvitations,
    discoverableStubs,
    ownedPublicCards,
    recentPublicCards,
    pendingSuggestionCount,
    openAccessRequests,
  };
}

export function getAuthorizedCardsForUser(
  userEmail: string,
  userId?: string,
): CapabilityCard[] {
  const overview = getWorkspaceOverviewForUser(userEmail, userId);
  return [...overview.ownedCards, ...overview.sharedCards.map((s) => s.card)];
}

function sameCardOwner(card: CapabilityCard, user: WorkUser): boolean {
  return (
    card.ownerId === user.id ||
    card.ownerEmail.toLowerCase() === user.email.toLowerCase()
  );
}

/**
 * @notice Stores one version in memory and writes the GraphRecord after the local save.
 */
async function recordCardVersion(
  state: PersistedGraphState,
  card: CapabilityCard,
  meta: {
    version: number;
    changeSummary: string;
    authorName: string;
    createdAt: string;
  },
): Promise<CardVersion> {
  const version: CardVersion = {
    id: `ver-${crypto.randomUUID().slice(0, 8)}`,
    cardId: card.id,
    version: meta.version,
    changeSummary: meta.changeSummary,
    authorName: meta.authorName,
    snapshot: snapshotFromCard(card),
    createdAt: meta.createdAt,
  };
  state.versions.unshift(version);
  saveGraphState(state);
  const saved = await syncGraphRecordToNeo4j("versions", version);
  if (!saved) {
    console.error(
      "[recordCardVersion] Durable version write failed:",
      version.id,
      "card",
      version.cardId,
      `v${version.version}`,
    );
  }
  return version;
}

const versionBackfillInflight = new Map<string, Promise<void>>();

/**
 * @notice Writes version 1 from the live card when history was never stored.
 *         Does nothing if any version already exists. Does not invent earlier snapshots.
 */
export async function ensureCardVersionHistory(cardId: string): Promise<void> {
  const pending = versionBackfillInflight.get(cardId);
  if (pending) return pending;
  const run = backfillCardVersionHistory(cardId).finally(() => {
    versionBackfillInflight.delete(cardId);
  });
  versionBackfillInflight.set(cardId, run);
  return run;
}

async function backfillCardVersionHistory(cardId: string): Promise<void> {
  const state = loadGraphState();
  const card = state.cards.find((item) => item.id === cardId);
  if (!card) return;
  if (state.versions.some((version) => version.cardId === card.id)) return;

  card.version = 1;
  await recordCardVersion(state, card, {
    version: 1,
    changeSummary: "Initial published Skill Card.",
    authorName: card.ownerName || "Owner",
    createdAt: card.createdAt || new Date().toISOString(),
  });
  const synced = await syncCardToNeo4j(card);
  if (!synced) {
    console.error(
      "[ensureCardVersionHistory] Durable card sync failed after backfilling version 1:",
      card.id,
    );
  }
}

export async function createCapabilityCard(input: {
  owner: WorkUser;
  /** When true, the card stays on the owner and is not filed under an organisation. */
  personal?: boolean;
  orgId?: string;
  teamId?: string;
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  visibility: CardVisibility;
  concepts: Array<Omit<CardConcept, "id" | "embedding">>;
  rules: Array<Omit<CardRule, "id">>;
  exampleQuestions: Array<Omit<ExampleQuestion, "id">>;
  toolConnectors: Array<Omit<CardToolConnector, "id">>;
  bookmarks?: Array<Omit<CardBookmark, "id">>;
  skills?: Array<Omit<CardSkill, "id">>;
  systemPrompts?: Array<Omit<CardSystemPrompt, "id">>;
  referenceDocs: Array<Omit<ReferenceDoc, "id" | "addedAt">>;
}): Promise<CapabilityCard> {
  const state = loadGraphState();
  const now = new Date().toISOString();
  const id = `card-${crypto.randomUUID().slice(0, 8)}`;

  // Personal cards stay off every organisation. An explicit org wins.
  // Otherwise a workplace card still inherits the owner's active org.
  const resolvedOrgId = input.personal
    ? undefined
    : input.orgId ||
      (input.visibility === "public" ? undefined : input.owner.activeOrgId);
  const resolvedTeam =
    input.personal || !input.teamId
      ? undefined
      : state.teams.find(
          (t) =>
            t.id === input.teamId &&
            (!resolvedOrgId || t.orgId === resolvedOrgId),
        );
  const visibility =
    input.visibility === "org_stub_requestable" && !resolvedOrgId
      ? "private"
      : input.visibility;
  const departmentLabel = resolvedTeam?.name || input.department;

  const conceptTexts = input.concepts.map(
    (c) =>
      `${departmentLabel} | ${input.title} | ${c.name}: ${c.summary} ${c.details}`,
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

  const bookmarks: CardBookmark[] = (input.bookmarks || []).map((b) => ({
    id: `bm-${crypto.randomUUID().slice(0, 8)}`,
    label: b.label,
    target: b.target,
    toolKey: b.toolKey,
    note: b.note,
  }));

  const skills: CardSkill[] = (input.skills || []).map((s) => ({
    id: `skill-${crypto.randomUUID().slice(0, 8)}`,
    name: s.name,
    description: s.description,
    instructions: s.instructions,
    sourceTool: s.sourceTool || "custom",
    addedAt: s.addedAt || now,
  }));

  const systemPrompts: CardSystemPrompt[] = (input.systemPrompts || []).map(
    (p) => ({
      id: `sp-${crypto.randomUUID().slice(0, 8)}`,
      title: p.title,
      promptText: p.promptText,
      sourceTool: p.sourceTool || "custom",
      addedAt: p.addedAt || now,
    }),
  );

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
    orgId: resolvedOrgId,
    teamId: resolvedTeam?.id,
    teamName: resolvedTeam?.name,
    title: input.title,
    department: departmentLabel,
    tagline: input.tagline,
    summary: input.summary,
    outOfScope: input.outOfScope,
    ownerId: input.owner.id,
    ownerName: input.owner.name,
    ownerEmail: input.owner.email,
    ownerRole: input.owner.role,
    visibility,
    version: 1,
    concepts,
    rules,
    exampleQuestions,
    toolConnectors,
    bookmarks,
    skills,
    systemPrompts,
    referenceDocs,
    selfTest: { offer: "pending", changedCount: 0 },
    createdAt: now,
    updatedAt: now,
  };

  state.cards.unshift(card);
  await recordCardVersion(state, card, {
    version: 1,
    changeSummary: "Initial published Capability Card.",
    authorName: input.owner.name,
    createdAt: now,
  });
  // Durable write must land in Neo4j GraphRecord; otherwise another serverless
  // instance 404s the card right after redirect. Retry once on soft failure.
  let synced = await syncCardToNeo4j(card);
  if (!synced) {
    await new Promise((r) => setTimeout(r, 300));
    synced = await syncCardToNeo4j(card);
  }
  if (!synced && process.env.NEO4J_URI) {
    console.error(
      "[createCapabilityCard] Neo4j GraphRecord sync failed; card may 404 on other instances:",
      card.id,
    );
  }

  scheduleGapReview(card.id);
  return card;
}

export async function updateCapabilityCard(input: {
  cardId: string;
  editor: WorkUser;
  changeSummary: string;
  patch: Partial<
    Pick<
      CapabilityCard,
      | "title"
      | "department"
      | "teamId"
      | "tagline"
      | "summary"
      | "outOfScope"
      | "visibility"
      | "concepts"
      | "rules"
      | "exampleQuestions"
      | "toolConnectors"
      | "mcpServers"
      | "bookmarks"
      | "skills"
      | "systemPrompts"
      | "referenceDocs"
      | "appearance"
    >
  >;
}): Promise<CapabilityCard | null> {
  await ensureCardVersionHistory(input.cardId);
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) return null;

  if (!sameCardOwner(card, input.editor)) {
    throw new Error("Only the card owner can edit this Capability Card.");
  }

  const before = snapshotFromCard(card);

  if (input.patch.title !== undefined) card.title = input.patch.title;
  if (input.patch.teamId !== undefined) {
    const matchedTeam = state.teams.find((t) => t.id === input.patch.teamId);
    card.teamId = matchedTeam?.id;
    card.teamName = matchedTeam?.name;
    if (matchedTeam) {
      card.department = matchedTeam.name;
    }
  } else if (input.patch.department !== undefined) {
    card.department = input.patch.department;
  }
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
  if (input.patch.mcpServers !== undefined) {
    card.mcpServers = normalizeMcpServers(input.patch.mcpServers);
  }
  if (input.patch.bookmarks !== undefined) {
    card.bookmarks = input.patch.bookmarks.map((b) => ({
      ...b,
      id: b.id || `bm-${crypto.randomUUID().slice(0, 8)}`,
    }));
  }
  if (input.patch.skills !== undefined) {
    const now = new Date().toISOString();
    card.skills = input.patch.skills.map((s) => ({
      ...s,
      id: s.id || `skill-${crypto.randomUUID().slice(0, 8)}`,
      addedAt: s.addedAt || now,
    }));
  }
  if (input.patch.systemPrompts !== undefined) {
    const now = new Date().toISOString();
    card.systemPrompts = input.patch.systemPrompts.map((p) => ({
      ...p,
      id: p.id || `sp-${crypto.randomUUID().slice(0, 8)}`,
      addedAt: p.addedAt || now,
    }));
  }
  if (input.patch.referenceDocs !== undefined) {
    card.referenceDocs = input.patch.referenceDocs.map((d) => ({
      ...d,
      id: d.id || `doc-${crypto.randomUUID().slice(0, 8)}`,
      addedAt: d.addedAt || new Date().toISOString(),
    }));
  }
  if (input.patch.appearance !== undefined) {
    card.appearance = sanitizeCardAppearance(input.patch.appearance) || {};
  }

  if (snapshotsEqual(before, snapshotFromCard(card))) {
    return card;
  }

  card.version += 1;
  card.updatedAt = new Date().toISOString();
  await recordCardVersion(state, card, {
    version: card.version,
    changeSummary: input.changeSummary || `Updated card to v${card.version}`,
    authorName: input.editor.name,
    createdAt: card.updatedAt,
  });
  await syncCardToNeo4j(card);
  scheduleSelfTestRegression(card.id);
  scheduleGapReview(card.id, input.changeSummary);
  return card;
}

/**
 * @notice Appends a teammate's note without letting them rewrite the rest of the card.
 */
export async function appendContributorContext(input: {
  cardId: string;
  contributor: WorkUser;
  title: string;
  content: string;
  toolKey?: ToolKey;
}): Promise<CapabilityCard> {
  const access = await resolveCardAccessForUser(
    input.cardId,
    input.contributor.email,
    input.contributor.id,
  );
  if (!access.card || !access.canContribute) {
    throw new Error(
      "Join this team’s card before adding context. Ask the owner if you are in a different function.",
    );
  }

  const title = input.title.trim();
  const content = input.content.trim();
  if (!title || !content) {
    throw new Error("Add a title and the context you want teammates to keep.");
  }

  await ensureCardVersionHistory(access.card.id);
  const state = loadGraphState();
  const card = state.cards.find((c) => c.id === access.card!.id);
  if (!card) throw new Error("Card not found");

  const now = new Date().toISOString();
  const doc: ReferenceDoc = {
    id: `doc-${crypto.randomUUID().slice(0, 8)}`,
    title: `${title} — ${input.contributor.name}`,
    content,
    docType: "notes",
    addedAt: now,
  };
  card.referenceDocs = [...(card.referenceDocs || []), doc];

  const contributor: CardContributor = {
    userId: input.contributor.id,
    name: input.contributor.name,
    email: input.contributor.email,
    department: input.contributor.department,
    toolKey: input.toolKey,
    addedAt: now,
  };
  const others = (card.contributors || []).filter(
    (c) => c.userId !== contributor.userId,
  );
  card.contributors = [...others, contributor];
  card.version += 1;
  card.updatedAt = now;

  await recordCardVersion(state, card, {
    version: card.version,
    changeSummary: `${input.contributor.name} added context`,
    authorName: input.contributor.name,
    createdAt: now,
  });
  scheduleSelfTestRegression(card.id);
  scheduleGapReview(card.id);
  await syncCardToNeo4j(card);
  return card;
}

/**
 * @notice Restores a saved snapshot as the live card and records that restore as a new version.
 */
export async function rollbackCapabilityCard(input: {
  cardId: string;
  editor: WorkUser;
  version: number;
}): Promise<CapabilityCard> {
  const state = loadGraphState();
  const card = state.cards.find((item) => item.id === input.cardId);
  if (!card) throw new Error("Card not found");
  if (!sameCardOwner(card, input.editor)) {
    throw new Error("Only the card owner can edit this Capability Card.");
  }

  const target = state.versions.find(
    (item) => item.cardId === card.id && item.version === input.version,
  );
  if (!target) throw new Error("Version not found.");
  if (snapshotsEqual(target.snapshot, snapshotFromCard(card))) {
    throw new Error("This version is already what the card uses.");
  }

  const snap = target.snapshot;
  const patch: Parameters<typeof updateCapabilityCard>[0]["patch"] = {
    title: snap.title,
    summary: snap.summary,
    concepts: (snap.concepts || []).map(conceptWithoutEmbedding),
    rules: snap.rules || [],
    exampleQuestions: snap.exampleQuestions || [],
    toolConnectors: snap.toolConnectors || [],
  };
  if (hasSnapshotKey(snap, "department") && snap.department !== undefined) {
    patch.department = snap.department;
  }
  if (hasSnapshotKey(snap, "tagline") && snap.tagline !== undefined) {
    patch.tagline = snap.tagline;
  }
  if (hasSnapshotKey(snap, "outOfScope") && snap.outOfScope !== undefined) {
    patch.outOfScope = snap.outOfScope;
  }
  if (hasSnapshotKey(snap, "visibility") && snap.visibility !== undefined) {
    patch.visibility = snap.visibility;
  }
  if (
    hasSnapshotKey(snap, "referenceDocs") &&
    Array.isArray(snap.referenceDocs)
  ) {
    patch.referenceDocs = snap.referenceDocs;
  }
  if (hasSnapshotKey(snap, "bookmarks") && Array.isArray(snap.bookmarks)) {
    patch.bookmarks = snap.bookmarks;
  }
  if (hasSnapshotKey(snap, "skills") && Array.isArray(snap.skills)) {
    patch.skills = snap.skills;
  }
  if (
    hasSnapshotKey(snap, "systemPrompts") &&
    Array.isArray(snap.systemPrompts)
  ) {
    patch.systemPrompts = snap.systemPrompts;
  }
  if (hasSnapshotKey(snap, "mcpServers") && Array.isArray(snap.mcpServers)) {
    patch.mcpServers = snap.mcpServers;
  }
  if (hasSnapshotKey(snap, "appearance")) {
    patch.appearance = snap.appearance || {};
  }

  const updated = await updateCapabilityCard({
    cardId: card.id,
    editor: input.editor,
    changeSummary: `Restored version ${input.version}. Asking this card uses that saved state.`,
    patch,
  });
  if (!updated) throw new Error("Card not found");
  return updated;
}

function hasSnapshotKey(
  snapshot: CardVersion["snapshot"],
  key: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(snapshot, key);
}

function conceptWithoutEmbedding(concept: CardConcept): CardConcept {
  const { embedding: _embedding, ...rest } = concept;
  return rest;
}

function scheduleSelfTestRegression(cardId: string): void {
  void import("@/lib/cards/self-test-runner")
    .then((mod) => mod.rerunApprovedSet(cardId))
    .catch((error) => {
      console.error(
        "[self-test] regression failed:",
        error instanceof Error ? error.message : error,
      );
    });
}

export function listSelfTestQuestions(cardId: string): SelfTestQuestion[] {
  return loadGraphState()
    .selfTestQuestions.filter((question) => question.cardId === cardId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function listSelfTestRuns(cardId: string): SelfTestRun[] {
  return loadGraphState()
    .selfTestRuns.filter((run) => run.cardId === cardId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function saveSelfTestQuestions(
  questions: SelfTestQuestion[],
): Promise<void> {
  if (questions.length === 0) return;
  const state = loadGraphState();
  for (const question of questions) {
    const index = state.selfTestQuestions.findIndex(
      (item) => item.id === question.id,
    );
    if (index >= 0) state.selfTestQuestions[index] = question;
    else state.selfTestQuestions.unshift(question);
  }
  saveGraphState(state);
  for (const question of questions) {
    const saved = await syncGraphRecordToNeo4j("selfTestQuestions", question);
    if (!saved) {
      console.error("[self-test] question write failed:", question.id);
    }
  }
}

export async function saveSelfTestRun(run: SelfTestRun): Promise<void> {
  const state = loadGraphState();
  const index = state.selfTestRuns.findIndex((item) => item.id === run.id);
  if (index >= 0) state.selfTestRuns[index] = run;
  else state.selfTestRuns.unshift(run);
  saveGraphState(state);
  const saved = await syncGraphRecordToNeo4j("selfTestRuns", run);
  if (!saved) {
    console.error("[self-test] run write failed:", run.id);
  }
}

export async function patchCardSelfTest(
  cardId: string,
  patch: CardSelfTestState,
): Promise<CapabilityCard | null> {
  const state = loadGraphState();
  const card = state.cards.find((item) => item.id === cardId);
  if (!card) return null;
  card.selfTest = {
    offer: patch.offer,
    changedCount: patch.changedCount,
    baselineVersion: patch.baselineVersion,
    latestRunId: patch.latestRunId,
  };
  saveGraphState(state);
  await syncCardToNeo4j(card);
  return card;
}

function countsForGap(gap: CardGapState) {
  return {
    openQuestions: gap.questions.filter((item) => item.status === "open").length,
    openConflicts: gap.conflicts.filter((item) => item.status === "open").length,
    pendingUpdates: gap.updates.filter((item) => item.status === "pending").length,
    reviewedAt: gap.reviewedAt,
    reviewedVersion: gap.reviewedVersion,
  };
}

export function listCardIds(): string[] {
  return loadGraphState().cards.map((card) => card.id);
}

export function getGapState(cardId: string): CardGapState | null {
  const state = loadGraphState();
  const card = state.cards.find((item) => item.id === cardId || item.slug === cardId);
  if (!card) return null;
  return state.gapStates.find((item) => item.cardId === card.id) || null;
}

/**
 * @notice Saves the owner-only review and copies counts onto the card for teammates.
 */
export async function saveGapState(gap: CardGapState): Promise<CardGapState> {
  const state = loadGraphState();
  const index = state.gapStates.findIndex(
    (item) => item.id === gap.id || item.cardId === gap.cardId,
  );
  if (index >= 0) state.gapStates[index] = gap;
  else state.gapStates.unshift(gap);
  const card = state.cards.find((item) => item.id === gap.cardId);
  if (card) card.quality = countsForGap(gap);
  saveGraphState(state);
  if (card) await syncCardToNeo4j(card);
  await syncGraphRecordToNeo4j("gapStates", gap);
  return gap;
}

function scheduleGapReview(cardId: string, changeSummary?: string): void {
  if (
    changeSummary?.startsWith("Answered a gap question") ||
    changeSummary?.startsWith("Approved a suggested update") ||
    changeSummary?.startsWith("Auto-applied") ||
    changeSummary?.startsWith("Kept ")
  ) {
    return;
  }
  void import("@/lib/cards/gap-runner")
    .then((mod) => mod.runGapReview(cardId))
    .catch((error) => {
      console.error(
        "[gap-review]",
        error instanceof Error ? error.message : error,
      );
    });
}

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
// Card Invitations & Guided Setup Progress
// ============================================================================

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
    commitInvitationPhase(existing, "reopen");
    existing.invitedName = input.invitedName || existing.invitedName;
    writeConnectorSetup(existing);
    resolveOpenCardInvites(state, card.id, normEmail);
    saveGraphState(state);
    await syncInvitationToNeo4j(existing);
    return existing;
  }

  const inv: CardInvitation = {
    id: `inv-${crypto.randomUUID().slice(0, 8)}`,
    token: `tcs_inv_${crypto.randomBytes(12).toString("hex")}`,
    cardId: card.id,
    cardTitle: card.title,
    cardDepartment: card.teamName || card.department,
    invitedEmail: normEmail,
    invitedName: input.invitedName?.trim(),
    invitedByUserId: input.inviter.id,
    invitedByName: input.inviter.name,
    status: "pending",
    selectedPlatform: "claude_enterprise",
    connectorSetup: {},
    completedConnectorIds: [],
    missingAccessConnectorIds: [],
    createdAt: new Date().toISOString(),
  };

  state.invitations.unshift(inv);
  resolveOpenCardInvites(state, card.id, normEmail);
  saveGraphState(state);
  await syncInvitationToNeo4j(inv);
  return inv;
}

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

export async function updateInvitationProgress(input: {
  tokenOrId: string;
  userEmail: string;
  verifiedEmails?: string[];
  accept?: boolean;
  selectedPlatform?: WorkAIPlatform;
  completedConnectorIds?: string[];
  missingAccessConnectorIds?: string[];
}): Promise<CardInvitation> {
  const state = loadGraphState();
  const inv = state.invitations.find(
    (i) => i.token === input.tokenOrId || i.id === input.tokenOrId,
  );
  if (!inv) throw new Error("Invitation not found.");
  if (inv.status === "revoked") {
    throw new Error("This invitation has been revoked by the card owner.");
  }

  const allowedEmails = new Set(
    [input.userEmail, ...(input.verifiedEmails || [])]
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!allowedEmails.has(inv.invitedEmail.toLowerCase())) {
    throw new Error(
      `This private invitation was sent to ${inv.invitedEmail}. You are currently signed in as ${input.userEmail}.`,
    );
  }

  if (input.accept && inv.status === "pending") {
    commitInvitationPhase(inv, "accept");
    resolveOpenCardInvites(state, inv.cardId, inv.invitedEmail);
  }
  if (input.selectedPlatform) {
    inv.selectedPlatform = input.selectedPlatform;
  }
  if (
    input.completedConnectorIds ||
    input.missingAccessConnectorIds
  ) {
    writeConnectorSetup(inv, {
      completed: input.completedConnectorIds,
      missing: input.missingAccessConnectorIds,
    });
  } else {
    writeConnectorSetup(inv);
  }

  saveGraphState(state);
  await syncInvitationToNeo4j(inv);
  return inv;
}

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

  commitInvitationPhase(inv, "revoke");
  saveGraphState(state);
  await syncInvitationToNeo4j(inv);
  return inv;
}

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

  const identity = accessRequestIdentity({
    cardId: card.id,
    requesterEmail: input.requesterEmail,
    requestType: input.requestType,
    connectorName: input.connectorName,
    resourceName: input.resourceName,
  });
  const existing = state.accessRequests.find(
    (req) =>
      req.status === "open" &&
      accessRequestIdentity(req) === identity,
  );
  if (existing) return existing;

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
  void syncGraphRecordToNeo4j("accessRequests", reqItem);
  return reqItem;
}

// ============================================================================
// Living Cards: Suggestions & Owner Review
// ============================================================================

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
  void syncGraphRecordToNeo4j("suggestions", item);
  return item;
}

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
    sug.status = transitionSuggestion(sug.status, "dismiss");
    saveGraphState(state);
    return { suggestion: sug };
  }

  sug.status = transitionSuggestion(sug.status, "approve");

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
// Focused Semantic + 1-Hop Relationship Context Assembler
// ============================================================================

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

export async function assembleGraphContextForQuestion(input: {
  question: string;
  userEmail: string;
  userId?: string;
  selectedCardIds?: string[];
}): Promise<GraphContextPacket> {
  await ensureGraphHydrated(true);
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
               conceptId: hop.id,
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
          conceptId: row.conceptId ? String(row.conceptId) : undefined,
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
            conceptId: hop.conceptId ? String(hop.conceptId) : undefined,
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
          conceptId: seed.concept.id,
          name: seed.concept.name,
          summary: seed.concept.summary,
          details: seed.concept.details,
          score: Number(seed.score.toFixed(3)),
          hop: 0,
        });
      }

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
                conceptId: neighbor.id,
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
  // Explicitly selected cards always stay in context, even with no concept hit.
  if (input.selectedCardIds && input.selectedCardIds.length > 0) {
    for (const id of input.selectedCardIds) touchedCardIds.add(id);
  } else if (touchedCardIds.size === 0) {
    for (const c of activeCards.slice(0, 3)) {
      touchedCardIds.add(c.id);
    }
  }
  const touchedConceptNames = new Set(
    matchedConcepts.map((m) => m.name.toLowerCase()),
  );

  const cardsUsed = activeCards
    .filter((c) => touchedCardIds.has(c.id))
    .map((c) => ({
      id: c.id,
      title: c.title,
      department: c.teamName || c.department,
      ownerName: c.ownerName,
      ownerEmail: c.ownerEmail,
      summary: c.summary,
      outOfScope: c.outOfScope,
    }));

  const matchedRules: GraphContextPacket["matchedRules"] = [];
  const relevantConnectors: GraphContextPacket["relevantConnectors"] = [];
  const matchedDocs: GraphContextPacket["matchedDocs"] = [];
  const matchedSkills: NonNullable<GraphContextPacket["matchedSkills"]> = [];
  const matchedSystemPrompts: NonNullable<
    GraphContextPacket["matchedSystemPrompts"]
  > = [];

  for (const card of activeCards) {
    if (!touchedCardIds.has(card.id)) continue;

    const owner = state.users.find(
      (u) =>
        u.id === card.ownerId ||
        u.email.toLowerCase() === card.ownerEmail.toLowerCase(),
    );

    for (const rule of card.rules) {
      const applies =
        rule.conceptNames.length === 0 ||
        touchedConceptNames.size === 0 ||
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

    for (const skill of card.skills || []) {
      matchedSkills.push({
        cardId: card.id,
        cardTitle: card.title,
        name: skill.name,
        description: skill.description,
        instructions: skill.instructions,
        sourceTool: skill.sourceTool,
      });
    }

    for (const sp of card.systemPrompts || []) {
      matchedSystemPrompts.push({
        cardId: card.id,
        cardTitle: card.title,
        title: sp.title,
        promptText: sp.promptText,
        sourceTool: sp.sourceTool,
      });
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
      const creatorHasLiveConnection = Boolean(
        owner && hasCreatorLiveConnectionForTool(owner, conn.toolKey),
      );
      relevantConnectors.push({
        cardId: card.id,
        cardTitle: card.title,
        connector: conn,
        userHasCompletedSetup:
          creatorHasLiveConnection ||
          isOwner ||
          (inv
            ? readConnectorSetup(inv)[conn.id] === "completed"
            : false),
        userMarkedMissingAccess: creatorHasLiveConnection
          ? false
          : Boolean(inv && readConnectorSetup(inv)[conn.id] === "missing_access"),
      });
    }

    for (const bm of card.bookmarks || []) {
      matchedDocs.push({
        cardId: card.id,
        cardTitle: card.title,
        title: `Bookmark: ${bm.label} (${bm.target})`,
        excerpt: bm.note,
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
    liveConnectorFindings: [],
    matchedSkills,
    matchedSystemPrompts,
    discoverableCardStubs: overview.discoverableStubs,
  };
}

export function hasCreatorLiveConnectionForTool(
  owner: WorkUser,
  toolKey: ToolKey,
): boolean {
  const c = owner.connections || {};
  if (toolKey === "github") {
    return isGithubConnected(owner);
  }
  if (toolKey === "google_drive") {
    return Boolean(c.google_drive?.accessToken);
  }
  if (toolKey === "slack") {
    return Boolean(c.slack?.accessToken);
  }
  if (toolKey === "notion") {
    return Boolean(c.notion?.accessToken);
  }
  if (toolKey === "claude_ai") {
    return Boolean(c.claude?.apiKey);
  }
  if (toolKey === "chatgpt_ai") {
    return Boolean(c.chatgpt?.apiKey);
  }
  return false;
}

export function getCardCreatorConnectionsSummary(card: CapabilityCard): Record<
  string,
  {
    creatorConnected: boolean;
    accountLabel: string | null;
  }
> {
  const state = loadGraphState();
  const owner = state.users.find(
    (u) =>
      u.id === card.ownerId ||
      u.email.toLowerCase() === card.ownerEmail.toLowerCase(),
  );
  if (!owner) return {};

  const statusList = getUserConnectionsStatus(owner);
  const byProvider = new Map(statusList.map((s) => [s.provider, s]));

  const mapToolToProvider = (
    toolKey: ToolKey,
  ): ConnectionProviderKey | null => {
    if (toolKey === "github") return "github";
    if (toolKey === "google_drive") return "google_drive";
    if (toolKey === "slack") return "slack";
    if (toolKey === "notion") return "notion";
    if (toolKey === "claude_ai") return "claude";
    if (toolKey === "chatgpt_ai") return "chatgpt";
    return null;
  };

  const out: Record<
    string,
    { creatorConnected: boolean; accountLabel: string | null }
  > = {};
  for (const conn of card.toolConnectors || []) {
    const prov = mapToolToProvider(conn.toolKey);
    const st = prov ? byProvider.get(prov) : undefined;
    out[conn.id] = {
      creatorConnected: Boolean(st?.connected),
      accountLabel: st?.accountLabel || null,
    };
  }
  return out;
}
