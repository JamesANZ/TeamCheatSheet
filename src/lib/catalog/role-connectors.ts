/**
 * @title Role-aware connector plan
 * @notice Turns signup role and free-text context into the connectors to ask for,
 * the permissions those connectors need, and the follow-up questions to ask after a read.
 */
import type { ConnectionProviderKey, ToolKey } from "@/lib/types";
import {
  resolveTemplateForDepartment,
  TOOL_CONNECTOR_CATALOG,
} from "@/lib/catalog/templates-and-tools";

export interface ConnectorPermission {
  scope: string;
  label: string;
  detail: string;
}

export interface RoleConnectorAsk {
  toolKey: ToolKey;
  provider: ConnectionProviderKey | null;
  requirement: "required" | "recommended";
  why: string;
  permissions: ConnectorPermission[];
  /** OAuth scopes sent to the provider after the in-app permission confirm. */
  oauthScopes: string[];
  readsLive: boolean;
}

const GITHUB_SCOPES = ["read:user", "user:email", "read:org", "repo"];

const PERMISSIONS: Partial<Record<ToolKey, ConnectorPermission[]>> = {
  github: [
    {
      scope: "read:user",
      label: "Profile",
      detail: "Read your GitHub username so the card can show who connected.",
    },
    {
      scope: "user:email",
      label: "Email",
      detail: "Read your verified GitHub emails to match your work account.",
    },
    {
      scope: "read:org",
      label: "Organisation membership",
      detail:
        "List the GitHub organisations you belong to so company repos can be chosen. GitHub still asks you to grant each organisation on the consent screen.",
    },
    {
      scope: "repo",
      label: "Repository contents (read)",
      detail:
        "Read code and docs in the repositories you attach, including private org repos. TeamCheatSheet does not write to GitHub.",
    },
  ],
  google_drive: [
    {
      scope: "email",
      label: "Google account email",
      detail: "Confirm which Google account is linking Drive.",
    },
    {
      scope: "drive.readonly",
      label: "Drive read-only",
      detail:
        "Read files and folders you can already open. TeamCheatSheet does not edit, delete, or share Drive files.",
    },
  ],
  notion: [
    {
      scope: "read_content",
      label: "Pages you share",
      detail:
        "Read Notion pages and databases you share with a read-only internal integration. Unshared pages stay invisible.",
    },
  ],
  slack: [
    {
      scope: "channels:read",
      label: "Channel list",
      detail:
        "List public channels so you can pick the ones teammates should check.",
    },
    {
      scope: "channels:history",
      label: "Message history (read)",
      detail:
        "Read recent messages in the channels you select. TeamCheatSheet does not post as you.",
    },
  ],
  sharepoint: [
    {
      scope: "sites.read",
      label: "Sites you can open",
      detail:
        "Name the SharePoint libraries teammates should use. Live Microsoft sign-in is not requested in this step.",
    },
  ],
  hubspot: [
    {
      scope: "none",
      label: "No account access",
      detail:
        "Name the pipeline or view. TeamCheatSheet does not sign in to HubSpot for you.",
    },
  ],
  salesforce: [
    {
      scope: "none",
      label: "No account access",
      detail:
        "Name the objects or queues teammates should check. No Salesforce login is requested.",
    },
  ],
  linear_jira: [
    {
      scope: "none",
      label: "No account access",
      detail:
        "Name the Linear team or Jira board. No tracker login is requested in this step.",
    },
  ],
  confluence: [
    {
      scope: "none",
      label: "No account access",
      detail: "Name the Confluence spaces that hold the current runbooks.",
    },
  ],
  accounting_erp: [
    {
      scope: "none",
      label: "No ledger access",
      detail:
        "Name the policy or module. Spend rules are written on the card; a finance login is not requested.",
    },
  ],
};

const PROVIDER_BY_TOOL: Partial<Record<ToolKey, ConnectionProviderKey>> = {
  github: "github",
  google_drive: "google_drive",
  notion: "notion",
  slack: "slack",
};

const ROLE_PRIMARY: Record<string, ToolKey[]> = {
  Engineering: ["github", "slack"],
  Legal: ["google_drive", "sharepoint"],
  "Business Development": ["notion", "hubspot", "slack"],
  "Accounting & Finance": ["google_drive", "accounting_erp"],
  "Product & Design": ["notion", "linear_jira"],
  Marketing: ["notion", "google_drive"],
  Operations: ["notion", "slack"],
  Executive: ["notion", "google_drive"],
  Custom: ["notion", "google_drive"],
};

const WHY: Partial<Record<ToolKey, string>> = {
  github:
    "Engineering cards start from the repositories you actually maintain. After you connect, we read the org repo list and ask which ones teammates should trust.",
  notion:
    "Your playbooks, specs, and deal notes usually live in Notion. After you connect, we read the pages you share and ask what is current.",
  google_drive:
    "Approved docs, decks, and policies usually live in Drive. After you connect, we list files you can open and ask which folders are the source of truth.",
  slack:
    "Recurring questions show up in a few channels. After you connect, we list channels so you can say which ones matter.",
  hubspot:
    "Deal stage and handoff status usually live in a CRM pipeline. Name that pipeline so the card points teammates at the live view.",
  salesforce:
    "Account and approval status often lives in Salesforce. Name the object or queue the card should point at.",
  sharepoint:
    "Templates and binders often live in SharePoint. Name the library teammates should open.",
  linear_jira:
    "Delivery status lives on a board. Name the team or project the card should mention.",
  confluence:
    "Runbooks often live in Confluence. Name the space that is still current.",
  accounting_erp:
    "Approval limits and close calendars live with finance systems. Name the policy or module the card should cite.",
};

interface TextSignal {
  toolKey: ToolKey;
  pattern: RegExp;
}

const TEXT_SIGNALS: TextSignal[] = [
  {
    toolKey: "github",
    pattern:
      /\b(github|repo|repos|repository|codebase|service|api|pull request)\b/i,
  },
  {
    toolKey: "notion",
    pattern: /\b(notion|wiki|playbook|spec|specs|handbook)\b/i,
  },
  {
    toolKey: "google_drive",
    pattern:
      /\b(google drive|gdrive|drive folder|google doc|deck|contract template)\b/i,
  },
  { toolKey: "sharepoint", pattern: /\b(sharepoint|onedrive)\b/i },
  { toolKey: "slack", pattern: /\b(slack|channel)\b/i },
  { toolKey: "hubspot", pattern: /\b(hubspot|pipeline|crm|deal desk)\b/i },
  { toolKey: "salesforce", pattern: /\bsalesforce\b/i },
  { toolKey: "linear_jira", pattern: /\b(linear|jira|sprint|ticket)\b/i },
  { toolKey: "confluence", pattern: /\bconfluence\b/i },
  {
    toolKey: "accounting_erp",
    pattern: /\b(netsuite|quickbooks|ramp|ledger|invoice)\b/i,
  },
];

function permissionsFor(toolKey: ToolKey): ConnectorPermission[] {
  return (
    PERMISSIONS[toolKey] || [
      {
        scope: "none",
        label: "No account access",
        detail: `Name the ${TOOL_CONNECTOR_CATALOG[toolKey]?.name || "source"} teammates should check. No login is requested.`,
      },
    ]
  );
}

function scopesFor(toolKey: ToolKey): string[] {
  if (toolKey === "github") return [...GITHUB_SCOPES];
  if (toolKey === "google_drive") return ["openid", "email", "drive.readonly"];
  return permissionsFor(toolKey).map((p) => p.scope);
}

/**
 * @notice Connectors to ask for, ordered, based on role plus what the person wrote at signup.
 */
export function planConnectorsForSignup(input: {
  department: string;
  jobTitle?: string;
  whatYouDo?: string;
}): RoleConnectorAsk[] {
  const template = resolveTemplateForDepartment(input.department || "Custom");
  const base = ROLE_PRIMARY[template.department] || ROLE_PRIMARY.Custom;
  const text = [input.jobTitle, input.whatYouDo, input.department]
    .filter(Boolean)
    .join("\n");

  const mentioned: ToolKey[] = [];
  for (const signal of TEXT_SIGNALS) {
    if (signal.pattern.test(text) && !mentioned.includes(signal.toolKey)) {
      mentioned.push(signal.toolKey);
    }
  }

  const ordered: ToolKey[] = [];
  for (const key of [...mentioned, ...base]) {
    if (!ordered.includes(key)) ordered.push(key);
  }

  return ordered.slice(0, 3).map((toolKey, index) => {
    const fromText = mentioned.includes(toolKey);
    const required = index === 0 || (fromText && mentioned[0] === toolKey);
    return {
      toolKey,
      provider: PROVIDER_BY_TOOL[toolKey] ?? null,
      requirement: required ? "required" : "recommended",
      why:
        WHY[toolKey] ||
        TOOL_CONNECTOR_CATALOG[toolKey]?.shortDescription ||
        "Connect the source teammates should check.",
      permissions: permissionsFor(toolKey),
      oauthScopes: scopesFor(toolKey),
      readsLive: Boolean(PROVIDER_BY_TOOL[toolKey]),
    };
  });
}

/**
 * @notice Questions to ask after a source has been read, using the resources that came back.
 */
export function followUpsAfterSource(input: {
  department: string;
  toolKey: ToolKey;
  whatYouDo?: string;
  resources: string[];
}): string[] {
  const template = resolveTemplateForDepartment(input.department || "Custom");
  const names = input.resources
    .map((r) => r.trim())
    .filter(Boolean)
    .slice(0, 6);
  const listed = names.length > 0 ? names.join(", ") : "";
  const focus = input.whatYouDo?.trim();

  if (input.toolKey === "github") {
    return [
      listed
        ? `Which of these repositories should other engineers treat as the source of truth: ${listed}?`
        : "Which repositories should other engineers treat as the source of truth?",
      "Which repos, folders, or branches should the card tell people to ignore?",
      focus
        ? `You said: “${focus.slice(0, 180)}”. What is the one rule or misconception teammates still get wrong?`
        : "What security, deploy, or architecture rule do people ask you about most?",
    ];
  }

  if (input.toolKey === "notion") {
    return [
      listed
        ? `Which of these Notion pages is current for ${template.label}: ${listed}?`
        : "Which Notion pages should teammates treat as the live playbook?",
      "What on those pages is outdated or out of scope?",
      "What question should another person on your team still add their own answer to?",
    ];
  }

  if (input.toolKey === "google_drive" || input.toolKey === "sharepoint") {
    return [
      listed
        ? `Which of these files or folders is the approved source: ${listed}?`
        : "Which folder should teammates open first?",
      "What requires your sign-off before someone treats a draft as final?",
      "What do other teams keep asking that the folder alone does not answer?",
    ];
  }

  if (input.toolKey === "slack") {
    return [
      listed
        ? `Which of these channels actually hold decisions: ${listed}?`
        : "Which channels should the card point teammates at?",
      "What gets repeated in those channels that should live on the card instead?",
    ];
  }

  return [
    `What exactly should teammates look at in ${TOOL_CONNECTOR_CATALOG[input.toolKey]?.name || "this source"}?`,
    "What is easy to get wrong if they only read the raw source?",
    "What should someone else on your team add from their own access?",
  ];
}

/**
 * @notice Same-org teammates in the same function can open a card and add context.
 */
export function peerMayUseCard(input: {
  sharesOrg: boolean;
  onCardTeam: boolean;
  userDepartment: string;
  cardDepartment: string;
}): boolean {
  if (!input.sharesOrg) return false;
  if (input.onCardTeam) return true;
  const userFn = resolveTemplateForDepartment(
    input.userDepartment || "",
  ).department;
  const cardFn = resolveTemplateForDepartment(
    input.cardDepartment || "",
  ).department;
  return userFn === cardFn && userFn !== "Custom";
}

export const GITHUB_OAUTH_SCOPE_ALLOWLIST = new Set(GITHUB_SCOPES);
