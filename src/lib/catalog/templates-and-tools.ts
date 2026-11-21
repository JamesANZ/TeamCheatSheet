import {
  Department,
  ToolCatalogItem,
  ToolKey,
  WorkAIPlatform,
} from "@/lib/types";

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
      "Connect recommended company tools in Claude Connectors / MCP and attach this Card's Workbase connection or Project instructions.",
    badge: "MCP + Native Connectors",
  },
  {
    key: "chatgpt",
    name: "ChatGPT Enterprise / Team",
    shortLabel: "ChatGPT",
    description:
      "Turn on the recommended Connectors in ChatGPT and link your personal Workbase connector or Custom GPT setup pack.",
    badge: "Connectors + Custom GPT",
  },
  {
    key: "copilot",
    name: "Microsoft 365 Copilot",
    shortLabel: "Microsoft Copilot",
    description:
      "Enable the listed Microsoft Graph / SharePoint / plugin connectors in Copilot Studio or M365 Copilot with this Card's instructions.",
    badge: "M365 Graph + Agents",
  },
  {
    key: "builtin",
    name: "Workbase Built-in Q&A",
    shortLabel: "Built-in Chat",
    description:
      "Ask questions immediately right here in Workbase—zero external AI setup required.",
    badge: "Instant Ready",
  },
];

export const TOOL_CONNECTOR_CATALOG: Record<ToolKey, ToolCatalogItem> = {
  github: {
    key: "github",
    name: "GitHub",
    category: "Code & Architecture",
    shortDescription:
      "Verify live code structure, smart contracts, configuration files, and README docs using your own GitHub permissions.",
    typicalDepartments: ["Engineering", "Operations"],
    resourceLabel: "Repositories (owner/repo)",
    resourcePlaceholder:
      "e.g. acme-pay/bank-vault-contracts, acme-pay/settlement-engine",
    supportsLiveDiscoveryInV1: true,
    platformGuides: {
      claude_enterprise: [
        "Open Claude Enterprise -> Settings -> Connectors -> Enable GitHub.",
        "Authorize with your work GitHub account and verify you have Read access to the repositories listed below.",
        "Keep your Workbase MCP connection enabled so Claude knows which files and rules inside those repos are authoritative.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise, click the Tools / Connectors icon in the composer -> Connect GitHub.",
        "Select or authorize the repositories listed on this card using your work GitHub login.",
        "Use your connected Workbase Card so ChatGPT follows the right investigation rules before reading code.",
      ],
      copilot: [
        "In Microsoft Copilot / GitHub Copilot Enterprise, enable the GitHub Repositories knowledge source.",
        "Confirm your GitHub organization membership includes Read access to the listed repositories.",
        "Paste or attach this Card's Copilot Agent instructions so answers are explained in plain English.",
      ],
      builtin: [
        "Connect your personal GitHub token (or OAuth) in Workbase so live repo checks run strictly under your own GitHub access.",
        "Even if you do not have GitHub access, you can still ask questions right away using the approved knowledge inside this card.",
      ],
    },
  },
  google_drive: {
    key: "google_drive",
    name: "Google Drive & Docs",
    category: "Documents & Policies",
    shortDescription:
      "Read approved agreements, playbooks, strategy decks, and spreadsheets stored in shared Google Drive folders.",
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
        "In Claude Enterprise -> Settings -> Connectors, click Connect next to Google Drive.",
        "Sign in with your company Google Workspace account and confirm you can open the shared folders listed below.",
      ],
      chatgpt: [
        "In ChatGPT -> Settings -> Connected Apps, connect Google Drive with your work Google account.",
        "Make sure the shared folders listed on this card appear in your Drive 'Shared with me' or Shared Drives.",
      ],
      copilot: [
        "In Copilot Studio / Connectors, enable the Google Drive connector (or synced OneDrive/SharePoint mirror) with your work account.",
      ],
      builtin: [
        "Confirm you can access the listed Google Drive folders, or use the policy summaries already embedded in this card.",
      ],
    },
  },
  sharepoint: {
    key: "sharepoint",
    name: "SharePoint & OneDrive",
    category: "Documents & Policies",
    shortDescription:
      "Access official legal templates, accounting policies, compliance binders, and board materials in Microsoft SharePoint.",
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
        "In Claude Enterprise -> Settings -> Connectors, enable the Microsoft SharePoint / OneDrive connector.",
        "Verify your work Microsoft account has viewer access to the SharePoint sites listed below.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connected Apps, turn on Microsoft SharePoint & OneDrive.",
        "Confirm you have permission to open the SharePoint libraries listed on this card.",
      ],
      copilot: [
        "Microsoft 365 Copilot automatically searches SharePoint sites you have permission to view.",
        "Verify you can open the specific SharePoint site URLs or libraries listed below so Copilot includes them.",
      ],
      builtin: [
        "Verify access to the listed SharePoint libraries for source verification alongside this card's built-in rules.",
      ],
    },
  },
  slack: {
    key: "slack",
    name: "Slack",
    category: "Team Communication",
    shortDescription:
      "Check active partner channels, incident updates, and recurring operational decisions in Slack.",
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
        "In Claude Enterprise -> Connectors, turn on the Slack connector with your workspace account.",
        "Join the public channels (or confirm invite to private channels) listed below so Claude can search them.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors, enable Slack (or add your Slack MCP connector) and ensure you are a member of the listed channels.",
      ],
      copilot: [
        "Enable the Slack Graph connector in Microsoft Copilot and verify membership in the listed channels.",
      ],
      builtin: [
        "Confirm membership in the listed Slack channels; key recurring Slack answers are already distilled into this card.",
      ],
    },
  },
  microsoft_teams: {
    key: "microsoft_teams",
    name: "Microsoft Teams",
    category: "Team Communication",
    shortDescription:
      "Follow cross-department threads, deal war-rooms, and leadership updates in Microsoft Teams.",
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
        "Enable the Microsoft Teams connector in Claude Enterprise -> Settings -> Connectors.",
      ],
      chatgpt: [
        "Enable the Microsoft Teams connector in ChatGPT Enterprise -> Connected Apps.",
      ],
      copilot: [
        "Microsoft 365 Copilot natively reads Teams channels you belong to—confirm you are a member of the listed channels.",
      ],
      builtin: [
        "Confirm membership in the listed Teams channels to view linked discussions.",
      ],
    },
  },
  notion: {
    key: "notion",
    name: "Notion",
    category: "Wikis & Playbooks",
    shortDescription:
      "Reference product specs, marketing messaging matrices, launch calendars, and team handbooks in Notion.",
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
        "In ChatGPT -> Connectors, connect Notion and select the pages or workspaces listed on this card.",
      ],
      copilot: [
        "Enable the Notion connector in Microsoft Copilot and confirm read access to the listed pages.",
      ],
      builtin: [
        "Confirm read access to the listed Notion pages alongside this card's approved notes.",
      ],
    },
  },
  confluence: {
    key: "confluence",
    name: "Confluence",
    category: "Wikis & Runbooks",
    shortDescription:
      "Look up runbooks, security architecture reviews, and compliance procedures in Atlassian Confluence.",
    typicalDepartments: ["Engineering", "Operations", "Legal"],
    resourceLabel: "Confluence Spaces",
    resourcePlaceholder:
      "e.g. SEC (Security & Audits), ENG (System Architecture)",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, connect Atlassian Confluence and verify access to the listed spaces.",
      ],
      chatgpt: [
        "In ChatGPT -> Connectors, enable Confluence and verify you can view the spaces listed below.",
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
      "Check partner pipeline stages, commercial deal notes, campaign performance, and onboarding blockers.",
    typicalDepartments: ["Business Development", "Marketing", "Executive"],
    resourceLabel: "Pipelines or Views",
    resourcePlaceholder: "e.g. Banking Partner Pipeline, Enterprise Deal Desk",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, turn on HubSpot CRM with your work login.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors, connect HubSpot so ChatGPT can check live deal stages and notes.",
      ],
      copilot: [
        "Enable HubSpot for Copilot in Microsoft Copilot Sales / Connectors.",
      ],
      builtin: [
        "Confirm viewer seat in HubSpot for the pipelines listed on this card.",
      ],
    },
  },
  salesforce: {
    key: "salesforce",
    name: "Salesforce",
    category: "Deals & Partnerships",
    shortDescription:
      "Inspect institutional partner accounts, commercial approvals, and contract renewal dates in Salesforce.",
    typicalDepartments: ["Business Development", "Executive", "Legal"],
    resourceLabel: "Objects, Reports, or Queues",
    resourcePlaceholder: "e.g. Partner Opportunities, Legal Redline Queue",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Connect Salesforce in Claude Enterprise -> Settings -> Connectors using your Salesforce seat.",
      ],
      chatgpt: [
        "Connect Salesforce in ChatGPT Enterprise -> Connectors and confirm read access to Opportunities & Accounts.",
      ],
      copilot: [
        "Enable Copilot for Sales / Salesforce connector in Microsoft 365 Copilot.",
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
      "Track active engineering sprints, bank integration tickets, security audit items, and launch blockers.",
    typicalDepartments: ["Engineering", "Operations", "Executive"],
    resourceLabel: "Teams, Projects, or Boards",
    resourcePlaceholder: "e.g. BANK-INT (Bank Integrations), SEC-AUDIT",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Connect Linear or Atlassian Jira in Claude Enterprise -> Settings -> Connectors.",
      ],
      chatgpt: [
        "Enable the Linear or Jira connector in ChatGPT -> Connectors.",
      ],
      copilot: ["Enable the Jira / Linear plugin in Microsoft Copilot."],
      builtin: ["Verify access to the listed Linear teams or Jira boards."],
    },
  },
  accounting_erp: {
    key: "accounting_erp",
    name: "NetSuite / QuickBooks / Ramp",
    category: "Finance & Spend",
    shortDescription:
      "Verify vendor approval status, budget owners, treasury controls, and monthly close schedules.",
    typicalDepartments: ["Accounting & Finance", "Operations", "Executive"],
    resourceLabel: "Modules, Policies, or Ledgers",
    resourcePlaceholder: "e.g. Vendor Procurement Tiers, Monthly Reserve Close",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Enable your company's Finance / Ramp / NetSuite MCP connector in Claude Enterprise (if authorized for your role).",
      ],
      chatgpt: [
        "Connect your authorized Finance / Accounting connector or exported policy sheets in ChatGPT.",
      ],
      copilot: [
        "Enable Dynamics / NetSuite / Finance connector in Microsoft Copilot for Finance.",
      ],
      builtin: [
        "Spend rules and approval thresholds are built directly into this card; ledger access is only needed for live invoice lookups.",
      ],
    },
  },
  custom_mcp: {
    key: "custom_mcp",
    name: "Internal API / Custom MCP",
    category: "Internal Systems",
    shortDescription:
      "Connect an internal company MCP server or custom dashboard used by your department.",
    typicalDepartments: ["Engineering", "Operations", "Custom"],
    resourceLabel: "MCP Server Name or Endpoint",
    resourcePlaceholder: "e.g. Internal Settlement Admin MCP",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors -> Add Custom Integration, paste the internal MCP URL.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors -> Custom MCP, add the internal connector URL and sign in.",
      ],
      copilot: ["Add the internal MCP / OpenAPI action in Copilot Studio."],
      builtin: [
        "Verify VPN / SSO access to the internal tool listed on this card.",
      ],
    },
  },
};

export interface DepartmentTemplate {
  department: Department;
  label: string;
  headline: string;
  description: string;
  suggestedTools: ToolKey[];
  starterInterviewPrompt: string;
  sampleQuestionsToAskCreator: string[];
}

export const DEPARTMENT_TEMPLATES: DepartmentTemplate[] = [
  {
    department: "Engineering",
    label: "Engineering Card",
    headline:
      "Architecture, repositories, security controls & system ownership",
    description:
      "Help coworkers understand how systems, smart contracts, integrations, and permissions work without digging through code themselves.",
    suggestedTools: ["github", "confluence", "linear_jira", "slack"],
    starterInterviewPrompt:
      "Hi! Let's turn your engineering knowledge into a Capability Card so teammates don't have to ping you on Slack for every system question. To start: what systems or technical areas do you own, and what are the top 2–3 questions people in other teams ask you most often?",
    sampleQuestionsToAskCreator: [
      "Which systems, services, or smart contracts do you maintain?",
      "What questions do non-engineers (CEO, Legal, Partnerships) repeatedly ask you?",
      "Which GitHub repos or docs have the real truth—and which ones are outdated?",
      "How are upgrades, permissions, or production changes secured?",
    ],
  },
  {
    department: "Legal",
    label: "Legal Card",
    headline:
      "Partner agreements, regulatory gates, standard terms & review rules",
    description:
      "Share standard contract rules, onboarding requirements, and redline boundaries so teams know what applies before escalating.",
    suggestedTools: ["google_drive", "sharepoint", "salesforce", "slack"],
    starterInterviewPrompt:
      "Let's create your Legal Capability Card! In plain terms, what kinds of contracts, regulations, or partner reviews do you handle—and what do colleagues in Sales, BD, or Engineering ask you over and over?",
    sampleQuestionsToAskCreator: [
      "What standard obligations apply to new partners or vendors?",
      "Where do approved templates and active review trackers live?",
      "Which clauses are non-negotiable vs. flexible, and when must a human lawyer step in?",
    ],
  },
  {
    department: "Business Development",
    label: "Business Development Card",
    headline:
      "Partner onboarding, deal stages, commercial terms & launch blockers",
    description:
      "Package how partner deals move from intro to launch, standard commercial guardrails, and where pipeline truth lives.",
    suggestedTools: ["hubspot", "salesforce", "slack", "google_drive"],
    starterInterviewPrompt:
      "Let's build your Business Development Card! Tell me about the partnerships or deals your team runs: how does onboarding a new partner work end-to-end, and what do other departments usually ask you about deal status or commercial terms?",
    sampleQuestionsToAskCreator: [
      "What are the stages and requirements to take a new partner live?",
      "Which CRM pipeline, Slack channels, or trackers hold live deal status?",
      "What typically slows down partner onboarding across Legal, Finance, or Engineering?",
    ],
  },
  {
    department: "Accounting & Finance",
    label: "Accounting & Finance Card",
    headline:
      "Spend approvals, vendor rules, treasury controls & close schedules",
    description:
      "Make approval limits, procurement steps, budget rules, and reporting schedules crystal clear across the company.",
    suggestedTools: ["sharepoint", "google_drive", "accounting_erp"],
    starterInterviewPrompt:
      "Let's build your Accounting & Finance Card! What policies, spend approvals, or financial processes do coworkers ask your team about most frequently—and what rules do people often misunderstand?",
    sampleQuestionsToAskCreator: [
      "What are the dollar thresholds and sign-offs needed for spending or vendor contracts?",
      "Where do official finance policies and close calendars live?",
      "What unwritten accounting or treasury rules should coworkers know before committing budget?",
    ],
  },
  {
    department: "Marketing",
    label: "Marketing Card",
    headline:
      "Brand positioning, approved claims, messaging & launch playbooks",
    description:
      "Give coworkers instant clarity on how we describe the product, which claims Compliance approved, and where latest assets live.",
    suggestedTools: ["notion", "google_drive", "hubspot", "slack"],
    starterInterviewPrompt:
      "Let's put together your Marketing Capability Card! What positioning, messaging rules, or launch processes do you want coworkers to get right—and what claims or outdated decks do people accidentally use?",
    sampleQuestionsToAskCreator: [
      "How should teammates describe our product to different audiences?",
      "What claims or wording require Legal/Compliance care?",
      "Which Notion pages or Drive folders have the current, approved messaging?",
    ],
  },
  {
    department: "Executive",
    label: "Executive / Strategy Card",
    headline:
      "Company priorities, operating cadence, KPIs & decision principles",
    description:
      "Share strategic context, quarterly goals, and decision guardrails with authorized leaders and project owners.",
    suggestedTools: ["notion", "google_drive", "slack", "hubspot"],
    starterInterviewPrompt:
      "Let's create an Executive Capability Card! What strategic priorities, company metrics, or decision principles would help your team align faster without waiting for a meeting?",
    sampleQuestionsToAskCreator: [
      "What are the top company priorities and non-goals right now?",
      "Which metrics and dashboards are the single source of truth?",
      "How should teams weigh trade-offs when escalating decisions?",
    ],
  },
  {
    department: "Custom",
    label: "Project or Custom Card",
    headline: "Any specialized project, launch war-room, or area of expertise",
    description:
      "Create a focused card for a specific initiative, customer segment, compliance audit, or internal workflow.",
    suggestedTools: ["google_drive", "notion", "slack", "github"],
    starterInterviewPrompt:
      "Let's create a custom Capability Card! Describe the project or area of work you want to share—who is this card for, and what questions should it help them answer?",
    sampleQuestionsToAskCreator: [
      "What specific project or domain does this card cover?",
      "Who will use this card, and what questions do they ask?",
      "Which tools, folders, or repos hold the authoritative context?",
    ],
  },
];
