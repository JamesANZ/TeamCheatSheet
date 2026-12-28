/**
 * @title TeamCheatSheet Domain Types
 * @notice Core TypeScript interfaces for Capability Cards, Organizations, Teams, user profiles, and invitations.
 */

export type PresetRoleCategory =
  | "Engineering"
  | "Legal"
  | "Business Development"
  | "Accounting & Finance"
  | "Product & Design"
  | "Marketing"
  | "Operations"
  | "Executive"
  | "Custom";

/**
 * @notice Supports preset role/team categories as well as any custom role or team name entered via "Other".
 */
export type Department = PresetRoleCategory | (string & {});

export type WorkAIPlatform =
  | "claude_enterprise"
  | "chatgpt"
  | "copilot"
  | "builtin";

export type AISourceTool = "claude" | "chatgpt" | "cursor" | "custom";

export type ConnectionProviderKey =
  | "github"
  | "google_drive"
  | "slack"
  | "notion"
  | "claude"
  | "chatgpt";

export interface CardSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
  sourceTool: AISourceTool;
  addedAt?: string;
}

export interface CardSystemPrompt {
  id: string;
  title: string;
  promptText: string;
  sourceTool: AISourceTool;
  addedAt?: string;
}

export interface UserStoredConnections {
  github?: {
    accessToken: string;
    username?: string;
    orgs?: string[];
    connectedAt: string;
  };
  google_drive?: {
    accessToken: string;
    refreshToken?: string;
    email?: string;
    connectedAt: string;
  };
  slack?: {
    accessToken: string;
    teamName?: string;
    connectedAt: string;
  };
  notion?: {
    accessToken: string;
    workspaceName?: string;
    connectedAt: string;
  };
  claude?: {
    apiKey?: string;
    workspaceLabel?: string;
    importedSkillsCount?: number;
    connectedAt: string;
  };
  chatgpt?: {
    apiKey?: string;
    workspaceLabel?: string;
    importedItemsCount?: number;
    connectedAt: string;
  };
}

export interface PublicConnectionStatus {
  provider: ConnectionProviderKey;
  connected: boolean;
  accountLabel?: string | null;
  connectedAt?: string | null;
  summary?: string | null;
}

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
  | "claude_ai"
  | "chatgpt_ai"
  | "custom_mcp"
  | "other";

export type OrgRole = "owner" | "admin" | "member";

export type DomainJoinPolicy = "auto_join" | "request_approval" | "invite_only";

/**
 * @notice Tool preference saved on a user's personal profile during onboarding or settings.
 */
export interface UserToolPreference {
  id: string;
  toolKey: ToolKey;
  name: string;
  resources: string[];
  notes: string;
}

/**
 * @notice Inline note, policy, or summary attached to a user profile or Capability Card.
 */
export interface ReferenceDoc {
  id: string;
  title: string;
  content: string;
  docType: "policy" | "playbook" | "notes" | "faq" | "repo_summary";
  addedAt: string;
}

/**
 * @notice Authenticated workplace employee stored in the workspace graph.
 */
export interface WorkUser {
  id: string;
  name: string;
  email: string;
  workEmail?: string;
  verifiedEmails?: string[];
  /** Addresses that confirmed an emailed code, or were already proven by the sign-in provider. */
  inboxVerifiedEmails?: string[];
  passwordHash?: string;
  role: string;
  department: Department;
  whatIOwn?: string;
  askMeAbout?: string[];
  preferredTools?: UserToolPreference[];
  personalContextDocs?: ReferenceDoc[];
  personalSkills?: CardSkill[];
  personalSystemPrompts?: CardSystemPrompt[];
  connections?: UserStoredConnections;
  /**
   * Setup progress. `account` until the profile intake finishes, then
   * `organisation` until an org is active, then `done`.
   */
  onboardingStep?: "account" | "organisation" | "done";
  /**
   * @deprecated Derived from `onboardingStep`. Still read on old rows.
   */
  onboardingCompleted?: boolean;
  activeOrgId?: string;
  image?: string;
  /**
   * @deprecated Prefer `connections.github.accessToken` via `getGithubAccessToken`.
   * Kept as a write-through mirror for JWT cold rematerialization.
   */
  githubToken?: string;
  githubUsername?: string;
  githubOrgs?: string[];
  /** GitHub org or username chosen for repo scope (personal or company). */
  preferredGithubWorkOrg?: string;
  personalMcpToken?: string;
  createdAt: string;
}

/**
 * @notice Membership record inside an Organization.
 */
export interface OrgMember {
  userId: string;
  email: string;
  name: string;
  orgRole: OrgRole;
  jobTitle: string;
  department: Department;
  joinedAt: string;
}

/**
 * @notice Organization container grouping members, custom teams, and Capability Cards.
 */
export interface Organization {
  id: string;
  name: string;
  slug: string;
  description: string;
  allowedDomain?: string;
  allowedGithubOrg?: string;
  domainJoinPolicy?: DomainJoinPolicy;
  /** Present only while the share code is on. Absence means disabled. */
  inviteCode?: string;
  /**
   * @deprecated Old switch. A stored `false` disables `inviteCode` until the
   * next save clears the string. Missing does not mean enabled by itself.
   */
  inviteCodeEnabled?: boolean;
  ownerId: string;
  members: OrgMember[];
  /** Visual identity applied to organisation Skill Cards. */
  branding?: OrgBranding;
  createdAt: string;
  updatedAt: string;
}

/**
 * @notice Request from a user (e.g. matching @domain or searching by org slug) to join an Organization.
 */
export interface OrgJoinRequest {
  id: string;
  orgId: string;
  orgName: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: string;
  userDepartment: Department;
  status: "pending" | "approved" | "declined";
  createdAt: string;
}

/**
 * @notice Custom team inside an Organization.
 */
/**
 * @notice Short-lived emailed code used to prove a mailbox before claiming its domain.
 */
export interface EmailDomainChallenge {
  id: string;
  userId: string;
  email: string;
  domain: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  lastSentAt: string;
  sendCount: number;
  windowStartedAt: string;
}

export interface Team {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  description: string;
  defaultTools: ToolKey[];
  memberUserIds: string[];
  leadUserId?: string;
  createdAt: string;
}

/**
 * @notice Invitation to join an Organization and optional starter Teams.
 */
export interface OrgInvitation {
  id: string;
  token: string;
  orgId: string;
  orgName: string;
  invitedEmail: string;
  invitedName?: string;
  orgRole: OrgRole;
  teamIds: string[];
  invitedByUserId: string;
  invitedByName: string;
  status: "pending" | "accepted" | "revoked";
  createdAt: string;
  acceptedAt?: string;
  revokedAt?: string;
}

/**
 * @notice Catalog metadata and per-platform setup steps for a workplace tool connector.
 */
export interface ToolCatalogItem {
  key: ToolKey;
  name: string;
  category: string;
  shortDescription: string;
  typicalDepartments: PresetRoleCategory[];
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
 * @notice Where a saved environment value is sent when the skill chat calls an HTTP MCP server.
 *         `placeholder` only fills `{{KEY}}` in the URL or headers.
 */
export type CardMcpEnvInject = "placeholder" | "header" | "query" | "bearer";

/**
 * @notice Environment value the card owner saves so visitors can use the MCP server without setup.
 *         Secret values stay on the server and are omitted from public card views.
 */
export interface CardMcpEnvVar {
  id: string;
  key: string;
  value: string;
  secret: boolean;
  inject: CardMcpEnvInject;
  description?: string;
}

/**
 * @notice Extra HTTP header sent with skill-chat calls. The value may contain `{{ENV_KEY}}`.
 */
export interface CardMcpHeader {
  id: string;
  name: string;
  value: string;
  secret: boolean;
}

/**
 * @notice MCP server attached to a Skill Card.
 *         `http` is a public HTTPS endpoint the skill chat calls.
 *         `stdio` is an install command for Cursor or Claude, with env filled in for the owner.
 */
export interface CardMcpServer {
  id: string;
  name: string;
  transport: "http" | "stdio";
  url?: string;
  command?: string;
  args?: string[];
  headers?: CardMcpHeader[];
  env: CardMcpEnvVar[];
  /** Skill chat calls enabled HTTPS servers. Local commands are install-only. */
  enabled: boolean;
}

/**
 * @notice Specific repo, folder, channel, or URL bookmark telling teammates what lives where.
 */
export interface CardBookmark {
  id: string;
  label: string;
  target: string;
  toolKey?: ToolKey;
  note: string;
}

/**
 * @notice Domain concept node with semantic embedding for focused retrieval.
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
 * @notice Card sharing mode: invite-only, org-discoverable stub, or open public link.
 */
export type CardVisibility = "private" | "org_stub_requestable" | "public";

export type CardLayout = "classic" | "compact" | "magazine" | "split";

export type CardHeaderStyle = "standard" | "banner" | "branded";

export type CardDensity = "comfortable" | "compact";

export type CardSectionId =
  | "sources"
  | "skills"
  | "mcp"
  | "bookmarks"
  | "notes"
  | "questions";

/**
 * @notice Per-card visual overrides. Missing keys inherit organisation branding
 *         or the product defaults.
 */
export interface CardAppearance {
  inheritOrgBranding?: boolean;
  layout?: CardLayout;
  headerStyle?: CardHeaderStyle;
  density?: CardDensity;
  accentColor?: string;
  canvasColor?: string;
  surfaceColor?: string;
  inkColor?: string;
  showOrgLogo?: boolean;
  hiddenSections?: CardSectionId[];
  sectionOrder?: CardSectionId[];
}

/**
 * @notice Organisation-wide Skill Card branding. Cards inherit this unless
 *         the owner turns inheritance off.
 */
export interface OrgBranding {
  enabled?: boolean;
  logoUrl?: string;
  wordmark?: string;
  accentColor?: string;
  canvasColor?: string;
  surfaceColor?: string;
  inkColor?: string;
  defaultLayout?: CardLayout;
  defaultHeaderStyle?: CardHeaderStyle;
  defaultDensity?: CardDensity;
}

/**
 * @notice Fully resolved look used to render a Skill Card.
 */
export interface ResolvedCardAppearance {
  layout: CardLayout;
  headerStyle: CardHeaderStyle;
  density: CardDensity;
  accentColor: string;
  canvasColor: string;
  surfaceColor: string;
  inkColor: string;
  accentInk: string;
  logoUrl?: string;
  wordmark?: string;
  showOrgLogo: boolean;
  hiddenSections: CardSectionId[];
  sectionOrder: CardSectionId[];
  source: "default" | "organisation" | "card";
}

/**
 * @notice Teammate who connected a relevant source and added context to a shared card.
 */
export interface CardContributor {
  userId: string;
  name: string;
  email: string;
  department: string;
  toolKey?: ToolKey;
  addedAt: string;
}

export interface CapabilityCard {
  id: string;
  slug: string;
  orgId?: string;
  teamId?: string;
  teamName?: string;
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerRole: string;
  contributors?: CardContributor[];
  /** Who can open the card. There is no separate draft/published phase. */
  visibility: CardVisibility;
  version: number;
  concepts: CardConcept[];
  rules: CardRule[];
  exampleQuestions: ExampleQuestion[];
  toolConnectors: CardToolConnector[];
  /** Live MCP servers and the environment visitors use without extra setup. */
  mcpServers?: CardMcpServer[];
  bookmarks?: CardBookmark[];
  skills?: CardSkill[];
  systemPrompts?: CardSystemPrompt[];
  referenceDocs: ReferenceDoc[];
  /** Owner-chosen layout and colour overrides for this card. */
  appearance?: CardAppearance;
  /** Owner-only self-test progress. Omitted from public card views. */
  selfTest?: CardSelfTestState;
  /**
   * Counts teammates can see. Question text and source excerpts stay with the owner.
   */
  quality?: CardQualityStatus;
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
  /**
   * One phase per connector. The id lists below are a projection of this map.
   */
  connectorSetup?: Record<string, "completed" | "missing_access">;
  completedConnectorIds: string[];
  missingAccessConnectorIds: string[];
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
 * @notice Restorable card state stored on a version.
 * @dev Newer snapshots include attachments and the fields a person can edit.
 *      Older snapshots omit those keys. A missing key means it was not stored,
 *      not that the list was empty.
 */
export interface CardVersionSnapshot {
  title: string;
  summary: string;
  conceptsCount: number;
  rulesCount: number;
  connectorsCount: number;
  concepts: CardConcept[];
  rules: CardRule[];
  exampleQuestions: ExampleQuestion[];
  toolConnectors: CardToolConnector[];
  mcpServers?: CardMcpServer[];
  department?: Department;
  tagline?: string;
  outOfScope?: string;
  visibility?: CardVisibility;
  bookmarks?: CardBookmark[];
  skills?: CardSkill[];
  systemPrompts?: CardSystemPrompt[];
  referenceDocs?: ReferenceDoc[];
  appearance?: CardAppearance;
  attachmentsCount?: number;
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
  snapshot: CardVersionSnapshot;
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
 * @notice Focused context packet assembled via semantic search and 1-hop concept links.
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
    conceptId?: string;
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
  liveConnectorFindings?: Array<{
    cardTitle: string;
    toolKey: string;
    target: string;
    status: "verified" | "no_connection" | "unavailable";
    summary: string;
    url?: string;
  }>;
  matchedSkills?: Array<{
    cardId: string;
    cardTitle: string;
    name: string;
    description: string;
    instructions: string;
    sourceTool: AISourceTool;
  }>;
  matchedSystemPrompts?: Array<{
    cardId: string;
    cardTitle: string;
    title: string;
    promptText: string;
    sourceTool: AISourceTool;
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

export type AuditKind =
  | "ask"
  | "public_ask"
  | "mcp"
  | "self_test"
  | "card_review";

export type SelfTestKind = "answerable" | "trap";

export type SelfTestSource = "generated" | "creator_added";

export type SelfTestStatus = "pending" | "approved" | "flagged" | "removed";

export type SelfTestFlagReason =
  | "wrong"
  | "incomplete"
  | "outdated"
  | "should_decline"
  | "should_not_decline";

export type SelfTestVerdict = "match" | "changed" | "declined" | "answered_trap";

export type SelfTestRunTrigger = "initial" | "version" | "question";

export interface SelfTestSourceRef {
  label: string;
  why?: string;
}

/**
 * @notice One question in a card's maintained self-test set.
 */
export interface SelfTestQuestion {
  id: string;
  cardId: string;
  question: string;
  kind: SelfTestKind;
  source: SelfTestSource;
  approvedAnswer?: string;
  status: SelfTestStatus;
  flagReason?: SelfTestFlagReason;
  latestAnswer?: string;
  latestSources?: SelfTestSourceRef[];
  /** Set when grounded Q&A threw before producing an answer. */
  answerError?: string;
  /** Regression run whose changed answer the owner has already reviewed. */
  acknowledgedRunId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SelfTestResult {
  questionId: string;
  question: string;
  kind: SelfTestKind;
  answer: string;
  sources: SelfTestSourceRef[];
  verdict: SelfTestVerdict;
  reason: string;
}

/**
 * @notice One pass of the card's test set, tied to a card version.
 */
export interface SelfTestRun {
  id: string;
  cardId: string;
  cardVersion: number;
  startedAt: string;
  finishedAt: string;
  trigger: SelfTestRunTrigger;
  passCount: number;
  changedCount: number;
  results: SelfTestResult[];
}

/**
 * @notice Badge and offer state stored on the card, outside version snapshots.
 */
export interface CardSelfTestState {
  offer: "pending" | "skipped" | "started";
  changedCount: number;
  baselineVersion?: number;
  latestRunId?: string;
}

/**
 * @notice Counts only. Safe to show teammates who cannot open the connected sources.
 */
export interface CardQualityStatus {
  openQuestions: number;
  openConflicts: number;
  pendingUpdates: number;
  reviewedAt?: string;
  reviewedVersion?: number;
}

export type GapRubric =
  | "location"
  | "definition"
  | "owner"
  | "contradiction"
  | "missing"
  | "stale";

export type GapTarget = "summary" | "bookmark" | "rule" | "concept" | "owner";

export type GapSourceKind =
  | "card"
  | "attachment"
  | "google_drive"
  | "github"
  | "notion"
  | "other";

export type GapQuestionStatus = "open" | "answered" | "dismissed";

/**
 * @notice A question for the creator. It does not say whether a fact is true.
 */
export interface GapQuestion {
  id: string;
  rubric: GapRubric;
  question: string;
  suggestion: string;
  target: GapTarget;
  sourceIds: string[];
  status: GapQuestionStatus;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConflictSide {
  id: string;
  sourceId: string;
  label: string;
  url?: string;
  claim: string;
  kind: GapSourceKind;
  /** True when the claim came from a source the card's viewers may not be able to open. */
  restricted: boolean;
}

export interface SourceConflict {
  id: string;
  topic: string;
  question: string;
  sides: ConflictSide[];
  status: "open" | "resolved";
  chosenSideId?: string;
  flaggedSideId?: string;
  fingerprint: string;
  createdAt: string;
  resolvedAt?: string;
}

/**
 * @notice A reversible text change. Path renames are the only low-risk auto-apply.
 */
export interface CardTextPatch {
  appendToSummary?: string;
  addBookmark?: {
    label: string;
    target: string;
    note: string;
    toolKey?: ToolKey;
  };
  addRule?: { title: string; instruction: string };
  addConcept?: { name: string; summary: string; details: string };
  replaceInCard?: { from: string; to: string };
}

export interface LivingUpdate {
  id: string;
  title: string;
  why: string;
  diff: string;
  risk: "low" | "normal";
  status: "pending" | "approved" | "declined";
  sourceId: string;
  sourceLabel: string;
  sourceUrl?: string;
  sourceKind: GapSourceKind;
  change: "edited" | "added" | "renamed" | "removed";
  patch: CardTextPatch;
  fingerprint: string;
  autoApplied?: boolean;
  createdAt: string;
  resolvedAt?: string;
}

export interface SourceWatch {
  id: string;
  kind: GapSourceKind;
  key: string;
  label: string;
  url?: string;
  fingerprint: string;
  excerpt: string;
  modifiedAt?: string;
  restricted: boolean;
}

export interface SourceFlag {
  id: string;
  sourceId: string;
  sourceLabel: string;
  sourceUrl?: string;
  topic: string;
  note: string;
  notifiedEmail?: string;
  createdAt: string;
}

export interface GapReviewEvent {
  id: string;
  at: string;
  action:
    | "reviewed"
    | "answered"
    | "dismissed"
    | "suggestion"
    | "approved"
    | "declined"
    | "auto_applied"
    | "flagged"
    | "resolved"
    | "edited";
  summary: string;
  sourceLabel?: string;
  sourceUrl?: string;
  version?: number;
}

/**
 * @notice Owner-only review state for one card. Excerpts never go out on the public card view.
 */
export interface CardGapState {
  id: string;
  cardId: string;
  reviewedVersion: number;
  reviewedAt?: string;
  modelId?: string;
  judgeProvider?: string;
  autoApplyLowRisk: boolean;
  questions: GapQuestion[];
  conflicts: SourceConflict[];
  updates: LivingUpdate[];
  watches: SourceWatch[];
  flags: SourceFlag[];
  log: GapReviewEvent[];
  driveChannel?: {
    id: string;
    resourceId?: string;
    expiration?: string;
  };
}

export type AuditAuthMode =
  | "session"
  | "oauth"
  | "personal_token"
  | "anonymous";

export type AuditFinishReason = "complete" | "aborted" | "error" | "unknown";

export type AuditCitationKind =
  | "card"
  | "concept"
  | "rule"
  | "doc"
  | "skill"
  | "prompt"
  | "live_github"
  | "live_connector"
  | "mcp"
  | "attachment";

/**
 * @notice One source that was pulled into an answer or MCP call, with the retrieval reason.
 */
export interface AuditCitation {
  id: string;
  kind: AuditCitationKind;
  label: string;
  why: string;
  cardId?: string;
  conceptId?: string;
  score?: number;
  hop?: 0 | 1;
  status?: string;
  url?: string;
  toolKey?: string;
  summary?: string;
}

/**
 * @notice A single MCP call or Ask answer, stored for the Activity page.
 */
export interface AuditEvent {
  id: string;
  kind: AuditKind;
  createdAt: string;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  orgIds: string[];
  cardIds: string[];
  cardOwnerIds: string[];
  cardTitles: string[];
  authMode: AuditAuthMode;
  userAgent?: string;
  method?: string;
  toolName?: string;
  question?: string;
  answer?: string;
  modelId?: string;
  status: "ok" | "error";
  finishReason?: AuditFinishReason;
  durationMs?: number;
  errorMessage?: string;
  citations: AuditCitation[];
}
