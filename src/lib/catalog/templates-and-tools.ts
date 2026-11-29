/**
 * @title Tool Connector Catalog, Sign-Up Role Presets & Department Templates
 * @notice Defines setup guides across workplace tools, sign-up role choices, and starter card templates.
 */
import type {
  Department,
  PresetRoleCategory,
  ToolCatalogItem,
  ToolKey,
  WorkAIPlatform,
} from "@/lib/types";

/**
 * @notice Multiple-choice options for "What role do you have in this organisation?" during sign-up.
 */
export const SIGNUP_ROLE_OPTIONS: Array<{
  id: PresetRoleCategory | "other";
  label: string;
  shortHint: string;
  titlePlaceholder: string;
  defaultTools: ToolKey[];
  responsibilityChips: string[];
}> = [
  {
    id: "Engineering",
    label: "Engineering",
    shortHint: "Software, infrastructure, security, data, or architecture",
    titlePlaceholder: "e.g. Staff Backend Engineer",
    defaultTools: ["github", "linear_jira", "confluence", "slack"],
    responsibilityChips: [
      "System architecture & APIs",
      "Codebase & repository ownership",
      "Deployments, incidents & security",
      "Technical partner integrations",
    ],
  },
  {
    id: "Legal",
    label: "Legal & Compliance",
    shortHint: "Contracts, redlines, regulatory review, and company policies",
    titlePlaceholder: "e.g. Commercial Counsel",
    defaultTools: ["google_drive", "sharepoint", "salesforce", "slack"],
    responsibilityChips: [
      "Contract reviews & redlines",
      "Standard NDA / MSA templates",
      "Regulatory & compliance gates",
      "Vendor legal sign-off",
    ],
  },
  {
    id: "Business Development",
    label: "Business Development & Sales",
    shortHint: "Partnerships, enterprise deals, pricing, and account handoffs",
    titlePlaceholder: "e.g. Head of Partnerships",
    defaultTools: ["hubspot", "salesforce", "slack", "google_drive"],
    responsibilityChips: [
      "Partner & customer pipeline",
      "Commercial pricing & deal terms",
      "Partner onboarding coordination",
      "Account escalations",
    ],
  },
  {
    id: "Accounting & Finance",
    label: "Accounting & Finance",
    shortHint: "Budgets, spend approvals, procurement, billing, and close",
    titlePlaceholder: "e.g. Finance Controller",
    defaultTools: ["accounting_erp", "sharepoint", "google_drive"],
    responsibilityChips: [
      "Vendor & budget approvals",
      "Procurement intake rules",
      "Invoicing & billing policies",
      "Monthly close & reporting",
    ],
  },
  {
    id: "Product & Design",
    label: "Product & Design",
    shortHint: "Roadmap, product specs, user research, and design systems",
    titlePlaceholder: "e.g. Senior Product Manager",
    defaultTools: ["notion", "linear_jira", "slack", "google_drive"],
    responsibilityChips: [
      "Product roadmap & specs",
      "Feature scope & requirements",
      "User research & feedback",
      "Design assets & UX patterns",
    ],
  },
  {
    id: "Marketing",
    label: "Marketing & Growth",
    shortHint: "Messaging, brand assets, launches, campaigns, and content",
    titlePlaceholder: "e.g. Product Marketing Lead",
    defaultTools: ["notion", "google_drive", "hubspot", "slack"],
    responsibilityChips: [
      "Product positioning & messaging",
      "Approved customer claims",
      "Launch plans & calendars",
      "Brand & sales enablement assets",
    ],
  },
  {
    id: "Operations",
    label: "Operations & People",
    shortHint: "Internal ops, IT, vendor ops, onboarding, and team processes",
    titlePlaceholder: "e.g. Head of Operations",
    defaultTools: ["notion", "slack", "google_drive", "linear_jira"],
    responsibilityChips: [
      "Internal workflows & runbooks",
      "Tool access & IT provisioning",
      "Employee onboarding & policies",
      "Cross-team project coordination",
    ],
  },
  {
    id: "Executive",
    label: "Executive / Leadership",
    shortHint: "Company strategy, goals, operating cadence, and key metrics",
    titlePlaceholder: "e.g. Chief Operating Officer",
    defaultTools: ["notion", "google_drive", "slack", "hubspot"],
    responsibilityChips: [
      "Quarterly goals & priorities",
      "Core company metrics & KPIs",
      "Executive approvals & escalations",
      "Board & investor updates",
    ],
  },
  {
    id: "other",
    label: "Other",
    shortHint: "Specify your own custom role, specialty, or function",
    titlePlaceholder: "e.g. Customer Success Lead",
    defaultTools: ["slack", "google_drive", "notion"],
    responsibilityChips: [
      "Core workflows I own",
      "Recurring questions from other teams",
      "Approval rules & boundaries",
      "Source-of-truth docs & folders",
    ],
  },
];

/**
 * @notice Returns consistent Tailwind badge classes for both preset categories and custom role/team labels.
 */
export function getDepartmentBadgeClasses(label: Department): string {
  const key = (label || "").trim().toLowerCase();
  if (
    key.includes("eng") ||
    key.includes("tech") ||
    key.includes("data") ||
    key.includes("sec")
  ) {
    return "bg-brand-50 text-brand-700 border-brand-200";
  }
  if (
    key.includes("legal") ||
    key.includes("complian") ||
    key.includes("risk")
  ) {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  if (
    key.includes("business") ||
    key.includes("sales") ||
    key.includes("partner") ||
    key.includes("bd")
  ) {
    return "bg-clay-50 text-clay-700 border-clay-200";
  }
  if (
    key.includes("financ") ||
    key.includes("account") ||
    key.includes("treasur")
  ) {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  if (key.includes("product") || key.includes("design")) {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (
    key.includes("market") ||
    key.includes("growth") ||
    key.includes("brand")
  ) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (
    key.includes("exec") ||
    key.includes("leader") ||
    key.includes("founder")
  ) {
    return "bg-stone-100 text-stone-800 border-stone-300";
  }
  if (
    key.includes("ops") ||
    key.includes("operat") ||
    key.includes("people") ||
    key.includes("hr")
  ) {
    return "bg-teal-50 text-teal-800 border-teal-200";
  }
  return "bg-surface-subtle text-ink-secondary border-line";
}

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
      "Verify live code, service configs, and README docs using your own GitHub access.",
    typicalDepartments: ["Engineering", "Product & Design", "Operations"],
    resourceLabel: "Repositories (owner/repo)",
    resourcePlaceholder: "e.g. your-org/core-api, your-org/web-app",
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
      "Product & Design",
      "Executive",
    ],
    resourceLabel: "Shared Drives or Folder Names",
    resourcePlaceholder: "e.g. Legal / Approved Templates, Product / Specs",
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
      "Access templates, finance policies, compliance binders, and company docs in SharePoint.",
    typicalDepartments: [
      "Legal",
      "Accounting & Finance",
      "Operations",
      "Executive",
    ],
    resourceLabel: "SharePoint Sites or Document Libraries",
    resourcePlaceholder: "e.g. Finance Hub > Policies, Legal > Contracts",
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
      "Check active project channels, incident threads, and operational decisions in Slack.",
    typicalDepartments: [
      "Business Development",
      "Engineering",
      "Product & Design",
      "Marketing",
      "Operations",
      "Executive",
    ],
    resourceLabel: "Slack Channels",
    resourcePlaceholder: "e.g. #eng-questions, #ask-legal, #launches",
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
    resourcePlaceholder: "e.g. Partnerships > Launch Coordination",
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
      "Product & Design",
      "Marketing",
      "Engineering",
      "Business Development",
      "Operations",
    ],
    resourceLabel: "Notion Teamspaces or Pages",
    resourcePlaceholder: "e.g. Product Wiki, Brand & Messaging Hub",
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
    resourcePlaceholder: "e.g. ENG (Architecture), OPS (Runbooks)",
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
      "Check pipeline stages, deal notes, and customer handoff details in HubSpot.",
    typicalDepartments: ["Business Development", "Marketing", "Executive"],
    resourceLabel: "Pipelines or Views",
    resourcePlaceholder: "e.g. Enterprise Pipeline, Partner Deals",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors, enable HubSpot CRM.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors, connect HubSpot to inspect live deal notes.",
      ],
      copilot: ["Enable HubSpot in Microsoft Copilot for Sales / Connectors."],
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
      "Inspect accounts, commercial approvals, and renewal dates in Salesforce.",
    typicalDepartments: ["Business Development", "Executive", "Legal"],
    resourceLabel: "Objects, Reports, or Queues",
    resourcePlaceholder: "e.g. Active Opportunities, Legal Review Queue",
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
      "Track active sprints, delivery tickets, roadmaps, and launch blockers.",
    typicalDepartments: [
      "Engineering",
      "Product & Design",
      "Operations",
      "Executive",
    ],
    resourceLabel: "Teams, Projects, or Boards",
    resourcePlaceholder: "e.g. CORE (Core Platform), PROD-ROADMAP",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Connect Linear or Jira in Claude Enterprise -> Settings -> Connectors.",
      ],
      chatgpt: ["Enable Linear or Jira in ChatGPT -> Connectors."],
      copilot: ["Enable the Jira or Linear plugin in Microsoft Copilot."],
      builtin: ["Verify access to the listed Linear teams or Jira boards."],
    },
  },
  accounting_erp: {
    key: "accounting_erp",
    name: "NetSuite / QuickBooks / Ramp",
    category: "Finance & Spend",
    shortDescription:
      "Verify vendor approvals, budget owners, spend limits, and monthly close schedules.",
    typicalDepartments: ["Accounting & Finance", "Operations", "Executive"],
    resourceLabel: "Modules, Policies, or Ledgers",
    resourcePlaceholder: "e.g. Procurement Intake, Monthly Close Calendar",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Enable your Finance / Ramp / NetSuite connector in Claude Enterprise if authorized.",
      ],
      chatgpt: [
        "Connect your authorized Finance connector or policy sheets in ChatGPT.",
      ],
      copilot: ["Enable Dynamics / NetSuite in Microsoft Copilot for Finance."],
      builtin: [
        "Spend thresholds are built into this card; ledger access is only needed for live invoice checks.",
      ],
    },
  },
  claude_ai: {
    key: "claude_ai",
    name: "Claude (Skills & Projects)",
    category: "AI Tools & Skills",
    shortDescription:
      "Import Custom Agent Skills (SKILL.md), Project instructions, and CLAUDE.md workflows so card recipients inherit them automatically.",
    typicalDepartments: [
      "Engineering",
      "Product & Design",
      "Legal",
      "Marketing",
      "Operations",
      "Executive",
    ],
    resourceLabel: "Imported Skills or Claude Projects",
    resourcePlaceholder: "e.g. code-review-skill, Legal Redline Project",
    supportsLiveDiscoveryInV1: true,
    platformGuides: {
      claude_enterprise: [
        "Attached Claude Skills and System Prompts are automatically served via this card's MCP link or downloadable as SKILL.md.",
      ],
      chatgpt: [
        "Attached Claude Skills and System Prompts are automatically included when querying this card.",
      ],
      copilot: [
        "Attached Claude Skills and System Prompts are included in this card's context.",
      ],
      builtin: [
        "All imported Claude Skills and System Prompts run automatically in Built-in Q&A with zero recipient setup.",
      ],
    },
  },
  chatgpt_ai: {
    key: "chatgpt_ai",
    name: "ChatGPT (Instructions & Prompts)",
    category: "AI Tools & Skills",
    shortDescription:
      "Import Custom Instructions, GPT workflows, OpenAI knowledge files, and exported prompt patterns onto your card.",
    typicalDepartments: [
      "Business Development",
      "Marketing",
      "Product & Design",
      "Operations",
      "Accounting & Finance",
      "Executive",
    ],
    resourceLabel: "Imported Instructions, GPTs, or Files",
    resourcePlaceholder: "e.g. Deal Desk Instructions, Brand Voice Prompt",
    supportsLiveDiscoveryInV1: true,
    platformGuides: {
      claude_enterprise: [
        "Imported ChatGPT instructions and prompt workflows are automatically available via MCP.",
      ],
      chatgpt: [
        "Imported ChatGPT instructions and prompt workflows are ready to copy or invoke via MCP.",
      ],
      copilot: [
        "Imported ChatGPT instructions are included in this card's context.",
      ],
      builtin: [
        "All imported ChatGPT instructions and prompt workflows run automatically in Built-in Q&A.",
      ],
    },
  },
  custom_mcp: {
    key: "custom_mcp",
    name: "Internal API / Custom MCP",
    category: "Internal Systems",
    shortDescription:
      "Connect an internal company MCP server or custom operational API.",
    typicalDepartments: ["Engineering", "Operations", "Custom"],
    resourceLabel: "MCP Server Name or Endpoint",
    resourcePlaceholder: "e.g. Internal Admin MCP",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "In Claude Enterprise -> Settings -> Connectors -> Add Custom Integration, paste the MCP URL.",
      ],
      chatgpt: [
        "In ChatGPT Enterprise -> Connectors -> Custom MCP, add the connector URL.",
      ],
      copilot: ["Add the internal MCP or OpenAPI action in Copilot Studio."],
      builtin: ["Verify SSO access to the internal tool listed on this card."],
    },
  },
  other: {
    key: "other",
    name: "Other Workplace Tool",
    category: "Custom Tool",
    shortDescription:
      "Specify any other tool, dashboard, or workspace your team relies on.",
    typicalDepartments: ["Custom", "Operations", "Product & Design"],
    resourceLabel: "Workspaces, Links, or Projects",
    resourcePlaceholder: "e.g. Figma Design System, Snowflake Analytics",
    supportsLiveDiscoveryInV1: false,
    platformGuides: {
      claude_enterprise: [
        "Enable the matching connector or MCP integration in Claude Enterprise if available, and confirm access to the listed workspace.",
      ],
      chatgpt: [
        "Enable the matching app or connector in ChatGPT Settings if available, and confirm access to the listed workspace.",
      ],
      copilot: [
        "Enable the matching Graph connector or plugin in Microsoft Copilot and verify read access.",
      ],
      builtin: [
        "Verify access to the listed tool workspace alongside the context embedded in this card.",
      ],
    },
  },
};

/**
 * @notice Starter template definition for creating role- or team-specific Capability Cards.
 */
export interface DepartmentTemplate {
  department: PresetRoleCategory;
  label: string;
  headline: string;
  description: string;
  suggestedTools: ToolKey[];
  starterInterviewPrompt: string;
  sampleQuestionsToAskCreator: string[];
}

/**
 * @notice Pre-configured starter templates for the Conversational Card Creator.
 */
export const DEPARTMENT_TEMPLATES: DepartmentTemplate[] = [
  {
    department: "Engineering",
    label: "Engineering",
    headline:
      "Architecture, repositories, security controls & system ownership",
    description:
      "Help coworkers understand how systems, services, and permissions work without digging through code.",
    suggestedTools: ["github", "confluence", "linear_jira", "slack"],
    starterInterviewPrompt:
      "Let's build your Engineering Card. What systems or technical areas do you own, and what are the top 2-3 questions other teams ask you?",
    sampleQuestionsToAskCreator: [
      "Which systems, services, or repositories do you maintain?",
      "What questions do non-engineers repeatedly ask you?",
      "Which repos or docs hold the truth, and which are outdated?",
      "How are deployments, permissions, or production changes handled?",
    ],
  },
  {
    department: "Legal",
    label: "Legal & Compliance",
    headline: "Agreements, regulatory gates, standard terms & review rules",
    description:
      "Share standard contract rules, onboarding gates, and redline boundaries before escalation.",
    suggestedTools: ["google_drive", "sharepoint", "salesforce", "slack"],
    starterInterviewPrompt:
      "Let's create your Legal Card. What contracts, policies, or reviews do you handle, and what do other teams ask you most often?",
    sampleQuestionsToAskCreator: [
      "What standard terms apply to new customers, partners, or vendors?",
      "Where do approved templates and active review trackers live?",
      "Which clauses are non-negotiable vs. flexible?",
    ],
  },
  {
    department: "Business Development",
    label: "Business Development",
    headline: "Deal stages, partner onboarding, commercial terms & handoffs",
    description:
      "Share how deals move to launch, commercial guardrails, and where pipeline truth lives.",
    suggestedTools: ["hubspot", "salesforce", "slack", "google_drive"],
    starterInterviewPrompt:
      "Let's build your Business Development Card. How do deals and partner handoffs work end to end, and what do other teams ask about?",
    sampleQuestionsToAskCreator: [
      "What are the stages to take a new customer or partner live?",
      "Which CRM pipeline or Slack channels hold live status?",
      "What commercial guardrails require leadership approval?",
    ],
  },
  {
    department: "Accounting & Finance",
    label: "Finance",
    headline: "Spend approvals, vendor rules, budgets & close schedules",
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
    department: "Product & Design",
    label: "Product & Design",
    headline: "Roadmap priorities, product specs, UX rules & release scope",
    description:
      "Share current roadmap scope, product specs, and design sources of truth.",
    suggestedTools: ["notion", "linear_jira", "slack", "google_drive"],
    starterInterviewPrompt:
      "Let's build your Product & Design Card. What product areas do you own, where do current specs live, and what do other teams ask most often?",
    sampleQuestionsToAskCreator: [
      "What product areas or user flows do you own?",
      "Where do up-to-date specs, roadmaps, and designs live?",
      "What is in scope right now vs. planned for later?",
    ],
  },
  {
    department: "Marketing",
    label: "Marketing",
    headline:
      "Brand positioning, approved claims, messaging & launch playbooks",
    description:
      "Share current product positioning, approved claims, and where the latest assets live.",
    suggestedTools: ["notion", "google_drive", "hubspot", "slack"],
    starterInterviewPrompt:
      "Let's build your Marketing Card. What positioning, approved claims, or launch rules should coworkers and their AI always get right?",
    sampleQuestionsToAskCreator: [
      "How should teammates describe our product externally?",
      "Which claims require extra review?",
      "Which Notion pages or Drive folders have the latest approved assets?",
    ],
  },
  {
    department: "Operations",
    label: "Operations",
    headline: "Internal processes, tooling access, runbooks & team handoffs",
    description:
      "Share operational runbooks, provisioning steps, and cross-team workflows.",
    suggestedTools: ["notion", "slack", "google_drive", "linear_jira"],
    starterInterviewPrompt:
      "Let's build your Operations Card. Which internal workflows, runbooks, or systems do you manage, and what do teammates ask you repeatedly?",
    sampleQuestionsToAskCreator: [
      "Which internal processes or systems do you run?",
      "How should teammates request access, support, or exceptions?",
      "Where are the official runbooks kept?",
    ],
  },
  {
    department: "Executive",
    label: "Executive",
    headline:
      "Company priorities, operating cadence, KPIs & decision principles",
    description:
      "Share quarterly goals, core metrics, and decision guardrails with authorized teammates.",
    suggestedTools: ["notion", "google_drive", "slack", "hubspot"],
    starterInterviewPrompt:
      "Let's create an Executive Card. What priorities, metrics, or decision principles help teams align faster?",
    sampleQuestionsToAskCreator: [
      "What are the top company priorities and non-goals right now?",
      "Which dashboards are the single source of truth?",
      "How should teams weigh trade-offs when escalating decisions?",
    ],
  },
  {
    department: "Custom",
    label: "Custom / Other",
    headline: "Any specialized team, project, or cross-functional workflow",
    description:
      "Create a focused card for any custom role, initiative, or internal workflow.",
    suggestedTools: ["google_drive", "notion", "slack", "github"],
    starterInterviewPrompt:
      "Describe the role, team, or workflow this card covers: who is it for, and what questions should it help answer?",
    sampleQuestionsToAskCreator: [
      "What area or workflow does this card cover?",
      "Who will use this card, and what questions do they ask?",
      "Which tools, folders, or repos hold the source of truth?",
    ],
  },
];

/**
 * @notice Resolves the closest DepartmentTemplate for any preset or custom role/team label.
 */
export function resolveTemplateForDepartment(
  label: Department,
): DepartmentTemplate {
  const exact = DEPARTMENT_TEMPLATES.find(
    (t) => t.department.toLowerCase() === (label || "").trim().toLowerCase(),
  );
  if (exact) return exact;

  const lower = (label || "").toLowerCase();
  if (
    lower.includes("eng") ||
    lower.includes("tech") ||
    lower.includes("dev")
  ) {
    return DEPARTMENT_TEMPLATES[0];
  }
  if (lower.includes("legal") || lower.includes("complian")) {
    return DEPARTMENT_TEMPLATES[1];
  }
  if (
    lower.includes("sales") ||
    lower.includes("partner") ||
    lower.includes("business")
  ) {
    return DEPARTMENT_TEMPLATES[2];
  }
  if (lower.includes("financ") || lower.includes("account")) {
    return DEPARTMENT_TEMPLATES[3];
  }
  if (lower.includes("product") || lower.includes("design")) {
    return DEPARTMENT_TEMPLATES[4];
  }
  if (lower.includes("market") || lower.includes("growth")) {
    return DEPARTMENT_TEMPLATES[5];
  }
  if (
    lower.includes("ops") ||
    lower.includes("operat") ||
    lower.includes("people")
  ) {
    return DEPARTMENT_TEMPLATES[6];
  }
  if (lower.includes("exec") || lower.includes("leader")) {
    return DEPARTMENT_TEMPLATES[7];
  }
  return DEPARTMENT_TEMPLATES[DEPARTMENT_TEMPLATES.length - 1];
}

export interface RoleContextExampleGuide {
  whyItMatters: string;
  exampleTitle: string;
  exampleBullets: string[];
  blankOutline: string;
}

/**
 * @notice Concrete examples showing users what context to provide and why, tailored to their role.
 */
export function getContextGuideForRole(
  label: Department,
): RoleContextExampleGuide {
  const tmpl = resolveTemplateForDepartment(label);

  switch (tmpl.department) {
    case "Engineering":
      return {
        whyItMatters:
          "Connecting GitHub gives a teammate's AI raw files, but your notes tell it how the system fits together, which repos matter, and how to answer recurring questions from non-engineers (like Partnerships or Legal).",
        exampleTitle: "Smart contracts & upgrade security",
        exampleBullets: [
          "How it works: Every bank gets its own isolated contract deployed from one audited blueprint (not one pooled contract).",
          "Where to check in GitHub: Connect company GitHub in Claude; inspect contracts/ for vault logic and deploy/ for bank configs (ignore legacy-v1/).",
          "Security rules: Upgrades require a 3-of-5 multisig + 48-hour timelock.",
        ],
        blankOutline:
          "- How it works in plain English: \n- Where to look (repos / folders to check vs. ignore): \n- Security or operational rules people always ask about: ",
      };

    case "Legal":
      return {
        whyItMatters:
          "Connecting Drive or SharePoint gives AI access to templates, while your notes clarify which clauses are non-negotiable vs. flexible before Sales or Ops escalates.",
        exampleTitle: "Partner agreement & redline rules",
        exampleBullets: [
          "Non-negotiable clauses: Segregated reserve accounts and same-day reporting cannot be waived.",
          "Where to check: Google Drive -> Legal / Approved Templates and Redline Tracker.",
          "When to escalate: Any change to indemnity or liability caps needs Counsel sign-off.",
        ],
        blankOutline:
          "- Standard terms & non-negotiables: \n- Which Drive / SharePoint folder has current templates: \n- What requires direct Legal approval: ",
      };

    case "Business Development":
      return {
        whyItMatters:
          "Helps Engineering, Legal, and Leadership see how deals move to launch, what commercial guardrails apply, and where live deal notes live.",
        exampleTitle: "Partner onboarding & pricing guardrails",
        exampleBullets: [
          "Go-live stages: Commercial sign-off -> Legal MSA -> Technical sandbox & certs -> Launch.",
          "Where status lives: HubSpot Enterprise Pipeline and #partner-launches in Slack.",
          "Commercial rules: Custom fee tiers or exclusivity require Deal Desk + Executive approval.",
        ],
        blankOutline:
          "- How deals / partners move to launch: \n- Which CRM view or Slack channel has live status: \n- Pricing or deal guardrails: ",
      };

    case "Accounting & Finance":
      return {
        whyItMatters:
          "Saves managers from pinging Finance on every purchase by spelling out approval thresholds, Total Contract Value rules, and monthly close cutoffs.",
        exampleTitle: "Vendor spend approvals & monthly close",
        exampleBullets: [
          "Approval tiers: Under $5k Team Lead; $5k-$25k Finance; $25k+ Finance + Legal (based on full annual contract value, not monthly cost).",
          "Where policies live: SharePoint -> Finance Hub > Global Procurement Policy.",
          "Close cutoff: Submit invoices and accruals over $10k by Business Day 2.",
        ],
        blankOutline:
          "- Approval thresholds & rules: \n- Where official forms / policies live: \n- Key deadlines or cutoffs: ",
      };

    default:
      return {
        whyItMatters:
          "Connected tools hold raw docs and messages; your short notes tell a teammate's AI which sources are current, how your workflows run, and what rules apply.",
        exampleTitle: `${label || "Team"} workflows & key sources`,
        exampleBullets: [
          "How it works: High-level summary of the process or area you own.",
          "Where truth lives: Exact Notion pages, Drive folders, Slack channels, or repos to check.",
          "Key rules: Common misconceptions or things that require your direct sign-off.",
        ],
        blankOutline:
          "- How this area works: \n- Exact folders, docs, or channels to check: \n- Key rules or boundaries: ",
      };
  }
}
