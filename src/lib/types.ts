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
  "claude_enterprise" | "chatgpt" | "copilot" | "builtin";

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

export interface CardToolConnector {
  id: string;
  toolKey: ToolKey;
  name: string;
  requirement: "required" | "optional";
  resources: string[];
  whyNeeded: string;
  accessContactEmail?: string;
}

export interface CardConcept {
  id: string;
  name: string;
  summary: string;
  details: string;
  relatedConceptNames: string[];
  embedding?: number[];
}

export interface CardRule {
  id: string;
  title: string;
  instruction: string;
  authoritySource?: string;
  conceptNames: string[];
}

export interface ExampleQuestion {
  id: string;
  question: string;
  whyItMatters: string;
  investigationHint: string;
  conceptNames: string[];
}

export interface ReferenceDoc {
  id: string;
  title: string;
  content: string;
  docType: "policy" | "playbook" | "notes" | "faq" | "repo_summary";
  addedAt: string;
}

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
