/**
 * @title TeamCheatSheet Domain Types
 * @notice Core TypeScript interfaces for Capability Cards, Neo4j nodes, private invitations, and context packets.
 */

export type Department =
  | "Engineering"
  | "Legal"
  | "Marketing"
  | "Business Development"
  | "Accounting & Finance"
  | "Executive"
  | "Operations"
  | "Custom";

export type WorkAIPlatform =
  | "claude_enterprise"
  | "chatgpt"
  | "copilot"
  | "builtin";

export type ToolKey =
  | "github"
  | "google_drive"
  | "sharepoint"
  | "slack"
  | "microsoft_teams"
  | "notion"
  | "confluence"
  | "hubspot"
  | "salesforce"
  | "linear_jira"
  | "accounting_erp"
  | "custom_mcp";

/**
 * @notice Authenticated workplace employee stored in Neo4j.
 */
export interface WorkUser {
  id: string;
  name: string;
  email: string;
  role: string;
  department: Department;
  image?: string;
  githubToken?: string;
  githubUsername?: string;
  personalMcpToken?: string;
  createdAt: string;
}

/**
 * @notice Catalog metadata and per-platform setup steps for a workplace tool connector.
 */
export interface ToolCatalogItem {
  key: ToolKey;
  name: string;
  category: string;
  shortDescription: string;
  typicalDepartments: Department[];
  resourceLabel: string;
  resourcePlaceholder: string;
  supportsLiveDiscoveryInV1: boolean;
  platformGuides: Record<WorkAIPlatform, string[]>;
}

/**
 * @notice Tool connector attached to a Capability Card with Required or Optional status.
 */
export interface CardToolConnector {
  id: string;
  toolKey: ToolKey;
  name: string;
  requirement: "required" | "optional";
  resources: string[];
  whyNeeded: string;
  accessContactEmail?: string;
}

/**
 * @notice Domain concept node stored in Neo4j with a 1536-dim vector embedding.
 */
export interface CardConcept {
  id: string;
  name: string;
  summary: string;
  details: string;
  relatedConceptNames: string[];
  embedding?: number[];
}

/**
 * @notice Explicit operational or compliance rule linked to one or more concepts.
 */
export interface CardRule {
  id: string;
  title: string;
  instruction: string;
  authoritySource?: string;
  conceptNames: string[];
}

/**
 * @notice Clickable starter question demonstrating what a Capability Card can answer.
 */
export interface ExampleQuestion {
  id: string;
  question: string;
  whyItMatters: string;
  investigationHint: string;
  conceptNames: string[];
}

/**
 * @notice Inline note, policy, or summary attached directly to a card.
 */
export interface ReferenceDoc {
  id: string;
  title: string;
  content: string;
  docType: "policy" | "playbook" | "notes" | "faq" | "repo_summary";
  addedAt: string;
}

/**
 * @notice Complete AI Capability Card packaging team context, rules, and tool connectors.
 */
export interface CapabilityCard {
  id: string;
  slug: string;
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerRole: string;
  visibility: "private" | "org_stub_requestable";
  status: "draft" | "published";
  version: number;
  concepts: CardConcept[];
  rules: CardRule[];
  exampleQuestions: ExampleQuestion[];
  toolConnectors: CardToolConnector[];
  referenceDocs: ReferenceDoc[];
  createdAt: string;
  updatedAt: string;
}

/**
 * @notice Private recipient invitation and guided setup checklist state.
 */
export interface CardInvitation {
  id: string;
  token: string;
  cardId: string;
  cardTitle: string;
  cardDepartment: Department;
  invitedEmail: string;
  invitedName?: string;
  invitedByUserId: string;
  invitedByName: string;
  status: "pending" | "accepted" | "revoked";
  selectedPlatform: WorkAIPlatform;
  completedConnectorIds: string[];
  missingAccessConnectorIds: string[];
  activated: boolean;
  createdAt: string;
  acceptedAt?: string;
  revokedAt?: string;
}

/**
 * @notice Request for a private card invitation or underlying tool permission.
 */
export interface AccessRequestItem {
  id: string;
  cardId: string;
  cardTitle: string;
  requesterEmail: string;
  requesterName: string;
  connectorName?: string;
  resourceName?: string;
  requestType: "card_invite" | "tool_permission";
  note: string;
  status: "open" | "resolved";
  createdAt: string;
}

/**
 * @notice Immutable version snapshot recorded when a card is created or updated.
 */
export interface CardVersion {
  id: string;
  cardId: string;
  version: number;
  changeSummary: string;
  authorName: string;
  snapshot: {
    title: string;
    summary: string;
    conceptsCount: number;
    rulesCount: number;
    connectorsCount: number;
    concepts: CardConcept[];
    rules: CardRule[];
    exampleQuestions: ExampleQuestion[];
    toolConnectors: CardToolConnector[];
  };
  createdAt: string;
}

/**
 * @notice Proposed card update surfaced from uncovered questions or coworker feedback.
 */
export interface UpdateSuggestion {
  id: string;
  cardId: string;
  title: string;
  reason: string;
  sourceQuestion?: string;
  suggestedByEmail?: string;
  suggestedConcept?: {
    name: string;
    summary: string;
    details: string;
    relatedConceptNames: string[];
  };
  suggestedRule?: {
    title: string;
    instruction: string;
    conceptNames: string[];
  };
  suggestedQuestion?: {
    question: string;
    whyItMatters: string;
    investigationHint: string;
    conceptNames: string[];
  };
  status: "pending" | "approved" | "dismissed";
  createdAt: string;
}

/**
 * @notice Focused context packet assembled via Neo4j vector search and 1-hop traversal.
 */
export interface GraphContextPacket {
  cardsUsed: Array<{
    id: string;
    title: string;
    department: Department;
    ownerName: string;
    ownerEmail: string;
    summary: string;
    outOfScope: string;
  }>;
  matchedConcepts: Array<{
    cardId: string;
    cardTitle: string;
    department: Department;
    name: string;
    summary: string;
    details: string;
    score: number;
    hop: 0 | 1;
    viaConcept?: string;
  }>;
  matchedRules: Array<{
    cardId: string;
    cardTitle: string;
    title: string;
    instruction: string;
    authoritySource?: string;
  }>;
  relevantConnectors: Array<{
    cardId: string;
    cardTitle: string;
    connector: CardToolConnector;
    userHasCompletedSetup: boolean;
    userMarkedMissingAccess: boolean;
  }>;
  matchedDocs: Array<{
    cardId: string;
    cardTitle: string;
    title: string;
    excerpt: string;
  }>;
  liveGitHubFindings: Array<{
    repo: string;
    status: "verified" | "no_token" | "forbidden_or_not_found";
    summary: string;
    url?: string;
  }>;
  discoverableCardStubs: Array<{
    id: string;
    title: string;
    department: Department;
    tagline: string;
    ownerName: string;
    ownerEmail: string;
  }>;
}
