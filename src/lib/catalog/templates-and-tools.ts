/**
 * @title Tool Connector Catalog & Department Templates
 * @notice Defines setup guides for Claude Enterprise, ChatGPT, Copilot, and Built-in Q&A across 12 workplace tools.
 */
import {
  Department,
  ToolCatalogItem,
  ToolKey,
  WorkAIPlatform,
} from "@/lib/types";

/**
 * @notice Supported workplace AI assistants that recipients can configure during onboarding.
 */
export const WORK_AI_PLATFORMS: Array<{
  key: WorkAIPlatform;
  name: string;
  shortLabel: string;
  description: string;
  badge: string;
}> = [
  {
    key: "claude_enterprise",
    name: "Claude Enterprise",
    shortLabel: "Claude Enterprise",
    description:
      "Connect recommended tools in Claude Connectors and attach your personal TeamCheatSheet MCP URL.",
    badge: "MCP + Connectors",
  },
  {
    key: "chatgpt",
    name: "ChatGPT Enterprise / Team",
    shortLabel: "ChatGPT",
    description:
      "Enable recommended Connectors in ChatGPT and attach your TeamCheatSheet MCP link or Custom GPT pack.",
    badge: "Connectors + GPT",
  },
  {
    key: "copilot",
    name: "Microsoft 365 Copilot",
    shortLabel: "Microsoft Copilot",
    description:
      "Enable the listed Graph or SharePoint connectors in Copilot with this card's instructions.",
    badge: "M365 + Agents",
  },
  {
    key: "builtin",
    name: "TeamCheatSheet Built-in Q&A",
    shortLabel: "Built-in Chat",
    description:
      "Ask questions immediately right here in TeamCheatSheet with zero external setup.",
    badge: "Instant Ready",
  },
];

/**
 * @notice Workplace tool connector registry with platform-specific setup checklists.
 */
export const TOOL_CONNECTOR_CATALOG: Record<ToolKey, ToolCatalogItem> = {
  github: {
    key: "github",
    name: "GitHub",
    category: "Code & Architecture",
    shortDescription:
      "Verify live code, smart contracts, config files, and README docs using your own GitHub access.",
    typicalDepartments: ["Engineering", "Operations"],
    resourceLabel: "Repositories (owner/repo)",
    resourcePlaceholder:
      "e.g. acme-pay/bank-vault-contracts, acme-pay/settlement-engine",
    supportsLiveDiscoveryInV1: true,
    platformGuides: {
      claude_enterprise: [
        "Open Claude Enterprise -> Settings -> Connectors -> Enable GitHub.",
        "Sign in with your work GitHub account and verify Read access to the listed repos.",
        "Keep your TeamCheatSheet MCP connection active so Claude knows which files and rules apply.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise, open Tools / Connectors -> Connect GitHub.",
        "Authorize the repositories listed below using your work GitHub login.",
        "Use your connected TeamCheatSheet Card so ChatGPT follows the right investigation rules.",
      ],
      copilot: [
        "In Copilot Enterprise, enable the GitHub Repositories knowledge source.",
        "Confirm your GitHub org membership includes Read access to the listed repos.",
        "Attach this card's Copilot Agent instructions for plain-English explanations.",
      ],
      builtin: [
        "Connect your personal GitHub token or OAuth in TeamCheatSheet so checks run under your own access.",
        "Without GitHub access, you can still ask questions using the approved knowledge inside this card.",
      ],
    },
  },
  google_drive: {
    key: "google_drive",
    name: "Google Drive & Docs",
    category: "Documents & Policies",
    shortDescription:
      "Read approved agreements, playbooks, decks, and sheets in shared Google Drive folders.",
    typicalDepartments: [
      "Legal",
      "Marketing",
      "Business Development",
      "Accounting & Finance",
      "Executive",
    ],
    resourceLabel: "Shared Drives or Folder Names",
    resourcePlaceholder:
      "e.g. Legal / Banking Partner MSAs, Finance / Spend Policies",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, connect Google Drive.",
        "Confirm your work Google account can open the shared folders listed below.",
      ],
      chatgpt: [
        "In ChatGPT -> Settings -> Connected Apps, connect Google Drive.",
        "Confirm the folders listed below appear in Shared Drives or Shared with me.",
      ],
      copilot: [
        "In Copilot Studio / Connectors, enable Google Drive with your work account.",
      ],
      builtin: [
        "Confirm access to the listed Google Drive folders, or use the summaries embedded in this card.",
      ],
    },
  },
  sharepoint: {
    key: "sharepoint",
    name: "SharePoint & OneDrive",
    category: "Documents & Policies",
    shortDescription:
      "Access legal templates, finance policies, compliance binders, and board docs in SharePoint.",
    typicalDepartments: [
      "Legal",
      "Accounting & Finance",
      "Operations",
      "Executive",
    ],
    resourceLabel: "SharePoint Sites or Document Libraries",
    resourcePlaceholder:
      "e.g. Finance Hub > Approval Policies, Legal > Partner Onboarding",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, enable Microsoft SharePoint / OneDrive.",
        "Confirm viewer access to the SharePoint sites listed below.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connected Apps, enable Microsoft SharePoint & OneDrive.",
        "Confirm permission to open the SharePoint libraries listed below.",
      ],
      copilot: [
        "Microsoft 365 Copilot automatically searches SharePoint sites you can view.",
        "Verify you can open the listed SharePoint libraries so Copilot includes them.",
      ],
      builtin: [
        "Verify access to the listed SharePoint libraries alongside this card's built-in rules.",
      ],
    },
  },
  slack: {
    key: "slack",
    name: "Slack",
    category: "Team Communication",
    shortDescription:
      "Check active partner channels, incident threads, and operational decisions in Slack.",
    typicalDepartments: [
      "Business Development",
      "Engineering",
      "Marketing",
      "Operations",
      "Executive",
    ],
    resourceLabel: "Slack Channels",
    resourcePlaceholder:
      "e.g. #partner-launches, #ask-legal, #eng-architecture",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Connectors, turn on Slack with your workspace account.",
        "Join the channels listed below so Claude can search them.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors, enable Slack and join the listed channels.",
      ],
      copilot: [
        "Enable the Slack Graph connector in Microsoft Copilot and verify channel membership.",
      ],
      builtin: [
        "Confirm membership in the listed Slack channels; recurring answers are already distilled into this card.",
      ],
    },
  },
  microsoft_teams: {
    key: "microsoft_teams",
    name: "Microsoft Teams",
    category: "Team Communication",
    shortDescription:
      "Follow cross-team threads, deal channels, and leadership updates in Microsoft Teams.",
    typicalDepartments: [
      "Business Development",
      "Legal",
      "Accounting & Finance",
      "Executive",
    ],
    resourceLabel: "Teams & Channels",
    resourcePlaceholder: "e.g. Banking Partnerships > Onboarding Status",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Enable Microsoft Teams in Claude Enterprise -> Settings -> Connectors.",
      ],
      chatgpt: [
        "Enable Microsoft Teams in ChatGPT Enterprise -> Connected Apps.",
      ],
      copilot: [
        "Microsoft 365 Copilot reads Teams channels you belong to. Confirm membership in the listed channels.",
      ],
      builtin: [
        "Confirm membership in the listed Teams channels to view linked threads.",
      ],
    },
  },
  notion: {
    key: "notion",
    name: "Notion",
    category: "Wikis & Playbooks",
    shortDescription:
      "Reference product specs, brand messaging, launch calendars, and handbooks in Notion.",
    typicalDepartments: [
      "Marketing",
      "Engineering",
      "Business Development",
      "Operations",
    ],
    resourceLabel: "Notion Teamspaces or Pages",
    resourcePlaceholder:
      "e.g. Brand & Messaging Hub, Product Architecture Wiki",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, connect Notion and grant access to the listed Teamspaces.",
      ],
      chatgpt: [
        "In ChatGPT -> Connectors, connect Notion and select the listed pages.",
      ],
      copilot: [
        "Enable the Notion connector in Microsoft Copilot and confirm read access.",
      ],
      builtin: [
        "Confirm read access to the listed Notion pages alongside this card's notes.",
      ],
    },
  },
  confluence: {
    key: "confluence",
    name: "Confluence",
    category: "Wikis & Runbooks",
    shortDescription:
      "Look up runbooks, security reviews, and compliance procedures in Atlassian Confluence.",
    typicalDepartments: ["Engineering", "Operations", "Legal"],
    resourceLabel: "Confluence Spaces",
    resourcePlaceholder:
      "e.g. SEC (Security & Audits), ENG (System Architecture)",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, connect Confluence and verify space access.",
      ],
      chatgpt: [
        "In ChatGPT -> Connectors, enable Confluence and verify space access.",
      ],
      copilot: [
        "Enable the Atlassian Confluence Graph connector in Microsoft Copilot.",
      ],
      builtin: ["Verify viewer permissions on the listed Confluence spaces."],
    },
  },
  hubspot: {
    key: "hubspot",
    name: "HubSpot CRM",
    category: "Deals & Marketing",
    shortDescription:
      "Check partner pipeline stages, commercial deal notes, and onboarding blockers in HubSpot.",
    typicalDepartments: ["Business Development", "Marketing", "Executive"],
    resourceLabel: "Pipelines or Views",
    resourcePlaceholder: "e.g. Banking Partner Pipeline, Enterprise Deal Desk",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, enable HubSpot CRM.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors, connect HubSpot to inspect live deal notes.",
      ],
      copilot: [
        "Enable HubSpot in Microsoft Copilot for Sales / Connectors.",
      ],
      builtin: [
        "Confirm viewer access in HubSpot for the pipelines listed on this card.",
      ],
    },
  },
  salesforce: {
    key: "salesforce",
    name: "Salesforce",
    category: "Deals & Partnerships",
    shortDescription:
      "Inspect partner accounts, commercial approvals, and renewal dates in Salesforce.",
    typicalDepartments: ["Business Development", "Executive", "Legal"],
    resourceLabel: "Objects, Reports, or Queues",
    resourcePlaceholder: "e.g. Partner Opportunities, Legal Redline Queue",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Connect Salesforce in Claude Enterprise -> Settings -> Connectors.",
      ],
      chatgpt: [
        "Connect Salesforce in ChatGPT Enterprise -> Connectors and confirm Opportunity read access.",
      ],
      copilot: [
        "Enable Copilot for Sales / Salesforce in Microsoft 365 Copilot.",
      ],
      builtin: [
        "Confirm read access to the listed Salesforce objects or reports.",
      ],
    },
  },
  linear_jira: {
    key: "linear_jira",
    name: "Linear / Jira",
    category: "Projects & Delivery",
    shortDescription:
      "Track active sprints, integration tickets, security audit items, and launch blockers.",
    typicalDepartments: ["Engineering", "Operations", "Executive"],
    resourceLabel: "Teams, Projects, or Boards",
    resourcePlaceholder: "e.g. BANK-INT (Bank Integrations), SEC-AUDIT",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Connect Linear or Jira in Claude Enterprise -> Settings -> Connectors.",
      ],
      chatgpt: [
        "Enable Linear or Jira in ChatGPT -> Connectors.",
      ],
      copilot: ["Enable the Jira or Linear plugin in Microsoft Copilot."],
      builtin: ["Verify access to the listed Linear teams or Jira boards."],
    },
  },
  accounting_erp: {
    key: "accounting_erp",
    name: "NetSuite / QuickBooks / Ramp",
    category: "Finance & Spend",
    shortDescription:
      "Verify vendor approvals, budget owners, treasury controls, and monthly close schedules.",
    typicalDepartments: ["Accounting & Finance", "Operations", "Executive"],
    resourceLabel: "Modules, Policies, or Ledgers",
    resourcePlaceholder: "e.g. Vendor Procurement Tiers, Monthly Reserve Close",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Enable your Finance / Ramp / NetSuite MCP connector in Claude Enterprise if authorized.",
      ],
      chatgpt: [
        "Connect your authorized Finance connector or policy sheets in ChatGPT.",
      ],
      copilot: [
        "Enable Dynamics / NetSuite in Microsoft Copilot for Finance.",
      ],
      builtin: [
        "Spend thresholds are built into this card; ledger access is only needed for live invoice checks.",
      ],
    },
  },
  custom_mcp: {
    key: "custom_mcp",
    name: "Internal API / Custom MCP",
    category: "Internal Systems",
    shortDescription:
      "Connect an internal company MCP server or custom operational tool.",
    typicalDepartments: ["Engineering", "Operations", "Custom"],
    resourceLabel: "MCP Server Name or Endpoint",
    resourcePlaceholder: "e.g. Internal Settlement Admin MCP",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors -> Add Custom Integration, paste the MCP URL.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors -> Custom MCP, add the connector URL.",
      ],
      copilot: ["Add the internal MCP or OpenAPI action in Copilot Studio."],
      builtin: [
        "Verify SSO access to the internal tool listed on this card.",
      ],
    },
  },
};

/**
 * @notice Starter template definition for creating department-specific Capability Cards.
 */
export interface DepartmentTemplate {
  department: Department;
  label: string;
  headline: string;
  description: string;
  suggestedTools: ToolKey[];
  starterInterviewPrompt: string;
  sampleQuestionsToAskCreator: string[];
}

/**
 * @notice Pre-configured department templates for the Conversational Card Creator.
 */
export const DEPARTMENT_TEMPLATES: DepartmentTemplate[] = [
  {
    department: "Engineering",
    label: "Engineering Card",
    headline:
      "Architecture, repositories, security controls & system ownership",
    description:
      "Help coworkers understand how systems, smart contracts, and permissions work without digging through code.",
    suggestedTools: ["github", "confluence", "linear_jira", "slack"],
    starterInterviewPrompt:
      "Let's build your Engineering Card. What systems or technical areas do you own, and what are the top 2-3 questions other teams ask you on Slack?",
    sampleQuestionsToAskCreator: [
      "Which systems, services, or smart contracts do you maintain?",
      "What questions do non-engineers repeatedly ask you?",
      "Which GitHub repos or docs hold the truth, and which are outdated?",
      "How are upgrades, permissions, or production changes secured?",
    ],
  },
  {
    department: "Legal",
    label: "Legal Card",
    headline:
      "Partner agreements, regulatory gates, standard terms & review rules",
    description:
      "Share standard contract rules, onboarding gates, and redline boundaries before escalation.",
    suggestedTools: ["google_drive", "sharepoint", "salesforce", "slack"],
    starterInterviewPrompt:
      "Let's create your Legal Card. What contracts, regulations, or partner reviews do you handle, and what do Sales, BD, or Engineering ask you most often?",
    sampleQuestionsToAskCreator: [
      "What standard obligations apply to new partners or vendors?",
      "Where do approved templates and active review trackers live?",
      "Which clauses are non-negotiable vs. flexible?",
    ],
  },
  {
    department: "Business Development",
    label: "Business Development Card",
    headline:
      "Partner onboarding, deal stages, commercial terms & launch blockers",
    description:
      "Share how partner deals move to launch, commercial guardrails, and where pipeline truth lives.",
    suggestedTools: ["hubspot", "salesforce", "slack", "google_drive"],
    starterInterviewPrompt:
      "Let's build your Business Development Card. How does partner onboarding work end to end, and what do other teams ask about deal status or commercial terms?",
    sampleQuestionsToAskCreator: [
      "What are the stages to take a new partner live?",
      "Which CRM pipeline or Slack channels hold live deal status?",
      "What typically slows down partner onboarding across teams?",
    ],
  },
  {
    department: "Accounting & Finance",
    label: "Accounting & Finance Card",
    headline:
      "Spend approvals, vendor rules, treasury controls & close schedules",
    description:
      "Make approval limits, procurement steps, and close cutoffs clear across the company.",
    suggestedTools: ["sharepoint", "google_drive", "accounting_erp"],
    starterInterviewPrompt:
      "Let's build your Finance Card. What spend approvals, procurement steps, or close schedules do coworkers ask about most often?",
    sampleQuestionsToAskCreator: [
      "What sign-offs are needed at each spend tier?",
      "Where do official finance policies and close calendars live?",
      "What procurement rules do people often miss before signing a contract?",
    ],
  },
  {
    department: "Marketing",
    label: "Marketing Card",
    headline:
      "Brand positioning, approved claims, messaging & launch playbooks",
    description:
      "Share current product positioning, approved claims, and where the latest assets live.",
    suggestedTools: ["notion", "google_drive", "hubspot", "slack"],
    starterInterviewPrompt:
      "Let's build your Marketing Card. What positioning, approved claims, or launch rules should coworkers and their AI always get right?",
    sampleQuestionsToAskCreator: [
      "How should teammates describe our product to external partners?",
      "Which claims require Legal or Compliance approval?",
      "Which Notion pages or Drive folders have the latest approved assets?",
    ],
  },
  {
    department: "Executive",
    label: "Executive / Strategy Card",
    headline:
      "Company priorities, operating cadence, KPIs & decision principles",
    description:
      "Share quarterly goals, core metrics, and decision guardrails with authorized leaders.",
    suggestedTools: ["notion", "google_drive", "slack", "hubspot"],
    starterInterviewPrompt:
      "Let's create an Executive Card. What quarterly priorities, metrics, or decision principles help teams align faster?",
    sampleQuestionsToAskCreator: [
      "What are the top company priorities and non-goals right now?",
      "Which dashboards are the single source of truth?",
      "How should teams weigh trade-offs when escalating decisions?",
    ],
  },
  {
    department: "Custom",
    label: "Project or Custom Card",
    headline: "Any specialized project, launch war-room, or internal workflow",
    description:
      "Create a focused card for a specific initiative, audit, or cross-functional workflow.",
    suggestedTools: ["google_drive", "notion", "slack", "github"],
    starterInterviewPrompt:
      "Let's create a Custom Card. Describe the project or workflow you want to share: who is this card for, and what questions should it answer?",
    sampleQuestionsToAskCreator: [
      "What project or workflow does this card cover?",
      "Who will use this card, and what questions do they ask?",
      "Which tools, folders, or repos hold the source of truth?",
    ],
  },
];
