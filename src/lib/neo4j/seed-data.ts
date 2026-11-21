/**
 * @title Seed Organization & Capability Cards
 * @notice Initial multi-department demo dataset seeded into Neo4j and local state.
 * @dev Models the real Slack smart-contract question alongside linked Legal, BD, and Finance cards.
 */
import {
  AccessRequestItem,
  CapabilityCard,
  CardInvitation,
  CardVersion,
  UpdateSuggestion,
  WorkUser,
} from "@/lib/types";

/**
 * @notice Demo workplace identities across Engineering, BD, Legal, Finance, and Executive teams.
 */
export const SEED_USERS: WorkUser[] = [
  {
    id: "user-james",
    name: "James Sangalli",
    email: "james@teamcheatsheet.com",
    role: "Staff Smart Contract & Platform Engineer",
    department: "Engineering",
    personalMcpToken: "tcs_mcp_james_demo_token_9f8a7b",
    createdAt: "2026-11-18T09:00:00.000Z",
  },
  {
    id: "user-jeanne",
    name: "Jeanne Bardin",
    email: "jeanne@teamcheatsheet.com",
    role: "Banking Partnerships & Operations Lead",
    department: "Business Development",
    personalMcpToken: "tcs_mcp_jeanne_demo_token_3c4d5e",
    createdAt: "2026-11-18T09:05:00.000Z",
  },
  {
    id: "user-sarah",
    name: "Sarah Chen",
    email: "sarah@teamcheatsheet.com",
    role: "General Counsel",
    department: "Legal",
    personalMcpToken: "tcs_mcp_sarah_demo_token_6e7f8a",
    createdAt: "2026-11-18T09:10:00.000Z",
  },
  {
    id: "user-elena",
    name: "Elena Rostova",
    email: "elena@teamcheatsheet.com",
    role: "VP of Business Development",
    department: "Business Development",
    personalMcpToken: "tcs_mcp_elena_demo_token_1a2b3c",
    createdAt: "2026-11-18T09:15:00.000Z",
  },
  {
    id: "user-marcus",
    name: "Marcus Vance",
    email: "marcus@teamcheatsheet.com",
    role: "VP Finance & Controller",
    department: "Accounting & Finance",
    personalMcpToken: "tcs_mcp_marcus_demo_token_4d5e6f",
    createdAt: "2026-11-18T09:20:00.000Z",
  },
  {
    id: "user-alex",
    name: "Alex Rivera",
    email: "alex@teamcheatsheet.com",
    role: "Chief Executive Officer",
    department: "Executive",
    personalMcpToken: "tcs_mcp_alex_demo_token_7g8h9i",
    createdAt: "2026-11-18T09:25:00.000Z",
  },
];

/**
 * @notice Seeded Capability Cards spanning Engineering, Legal, Business Development, and Finance.
 */
export const SEED_CARDS: CapabilityCard[] = [
  {
    id: "card-eng-smart-contracts",
    slug: "engineering-bank-smart-contracts",
    title: "Stablecoin & Bank Smart Contracts Card",
    department: "Engineering",
    tagline:
      "Per-bank smart contracts, token minting/burning, upgrade security, and settlement integrations.",
    summary:
      "Covers our shared token blueprint vs. per-bank isolated vault contracts, 3-of-5 multisig + 48h timelock upgrade security, and bank settlement APIs.",
    outOfScope:
      "Does not approve production deployments, share signing keys, or cover commercial bank fee terms (see Legal and BD cards).",
    ownerId: "user-james",
    ownerName: "James Sangalli",
    ownerEmail: "james@teamcheatsheet.com",
    ownerRole: "Staff Smart Contract & Platform Engineer",
    visibility: "org_stub_requestable",
    status: "published",
    version: 2,
    concepts: [
      {
        id: "concept-eng-1",
        name: "Per-Bank Smart Contract Architecture",
        summary:
          "Every bank runs the exact same audited smart contract template, deployed as a separate isolated proxy per bank via BankFactory.",
        details:
          "We do not pool all banks into one shared vault or write custom Solidity per bank. Each partner gets a dedicated BankSettlementVault proxy deployed from one audited blueprint, with its own daily mint/burn cap, whitelisted settlement wallet, and independent pause switch.",
        relatedConceptNames: [
          "Upgradeability & Timelock Security",
          "Minting, Burning & Role Permissions",
          "Banking Partner Onboarding",
        ],
      },
      {
        id: "concept-eng-2",
        name: "Upgradeability & Timelock Security",
        summary:
          "Contracts use UUPS upgradeable proxies gated by an external audit, 3-of-5 hardware Multisig, 48-hour on-chain Timelock, and guardian pause role.",
        details:
          "No single engineer or server can upgrade a contract. Every upgrade requires: (1) an external audit diff check, (2) 3-of-5 hardware signatures on the Protocol Security Safe, and (3) a 48-hour on-chain TimelockController delay with automated alerts. A Security Guardian multisig can cancel or pause any queued upgrade immediately.",
        relatedConceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Minting, Burning & Role Permissions",
        ],
      },
      {
        id: "concept-eng-3",
        name: "Minting, Burning & Role Permissions",
        summary:
          "HSM-backed relayers can only mint within per-bank 24h rate limits after verified fiat webhooks; PAUSER_ROLE isolates individual banks.",
        details:
          "MINTER_ROLE is held by each bank's isolated HSM settlement service and capped on-chain per 24h epoch. Exceeding the daily cap reverts unless Treasury and Compliance co-sign a limit raise. PAUSER_ROLE freezes a single bank vault without affecting other partners.",
        relatedConceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Upgradeability & Timelock Security",
          "Banking Partner Onboarding",
        ],
      },
      {
        id: "concept-eng-4",
        name: "Banking Partner Onboarding",
        summary:
          "Technical onboarding takes ~5 days once sandbox keys and wallet screening arrive; delays usually stem from bank mTLS certificates.",
        details:
          "Engineering launch steps: (1) deploy isolated BankSettlementVault via BankFactory, (2) configure mTLS webhook certs in settlement-engine, and (3) complete testnet mint/burn drills. Acme Regional Bank's sandbox vault is live and waiting on mTLS cert exchange plus Legal's reserve-attestation schedule.",
        relatedConceptNames: ["Per-Bank Smart Contract Architecture"],
      },
    ],
    rules: [
      {
        id: "rule-eng-1",
        title: "Explain smart contracts in plain business language first",
        instruction:
          "For non-engineers, lead with 'same audited blueprint, separate isolated vault per bank' before mentioning Solidity contract names like BankFactory or UUPS proxies.",
        authoritySource: "Engineering Card Core Rules",
        conceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Upgradeability & Timelock Security",
        ],
      },
      {
        id: "rule-eng-2",
        title: "Check deployments/ config before quoting live caps or addresses",
        instruction:
          "Verify live bank caps or addresses in GitHub when connected. If the user lacks GitHub access, state that architectural answers come from the Engineering Card and live code checks require GitHub read permission.",
        authoritySource: "GitHub: teamcheatsheet-org/bank-vault-contracts",
        conceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Minting, Burning & Role Permissions",
        ],
      },
    ],
    exampleQuestions: [
      {
        id: "eq-eng-1",
        question:
          "Do we use one smart contract or does each bank get its own smart contract, and how do we secure upgrades?",
        whyItMatters:
          "The Slack question that sparked TeamCheatSheet, essential for partnerships, legal risk, and bank due diligence.",
        investigationHint:
          "Combine Per-Bank Smart Contract Architecture and Upgradeability & Timelock Security.",
        conceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Upgradeability & Timelock Security",
        ],
      },
      {
        id: "eq-eng-2",
        question:
          "Who controls token minting and burning, and can one bank problem affect other banks?",
        whyItMatters:
          "Explains blast-radius isolation and HSM rate limits for risk reviews.",
        investigationHint:
          "Check Minting, Burning & Role Permissions and per-bank pause isolation.",
        conceptNames: [
          "Minting, Burning & Role Permissions",
          "Per-Bank Smart Contract Architecture",
        ],
      },
      {
        id: "eq-eng-3",
        question:
          "What engineering steps are required to onboard a new banking partner?",
        whyItMatters:
          "Separates fast engineering setup from external certificate or legal blockers.",
        investigationHint: "Use Banking Partner Onboarding.",
        conceptNames: ["Banking Partner Onboarding"],
      },
    ],
    toolConnectors: [
      {
        id: "conn-eng-github",
        toolKey: "github",
        name: "GitHub",
        requirement: "optional",
        resources: [
          "openzeppelin/openzeppelin-contracts",
          "teamcheatsheet-org/bank-vault-contracts",
          "teamcheatsheet-org/settlement-engine",
        ],
        whyNeeded:
          "Inspect live Solidity contracts, timelock settings, and deployment configs when you have GitHub read access.",
        accessContactEmail: "james@teamcheatsheet.com",
      },
      {
        id: "conn-eng-confluence",
        toolKey: "confluence",
        name: "Confluence",
        requirement: "optional",
        resources: ["SEC (Smart Contract Audits & Security Runbooks)"],
        whyNeeded: "Holds external audit PDFs and multisig checklists.",
        accessContactEmail: "james@teamcheatsheet.com",
      },
    ],
    referenceDocs: [
      {
        id: "doc-eng-1",
        title: "Bank Vault Architecture & Security Brief",
        docType: "repo_summary",
        content:
          "Approved by James Sangalli: 1) Single audited BankSettlementVault implementation (Solidity 0.8.26, OpenZeppelin UUPSUpgradeable). 2) BankFactory deploys an isolated ERC1967Proxy per bank with independent caps and pause switches. 3) Upgrades require 3-of-5 Protocol Security Safe signers + 48h TimelockController; Security Guardian 2-of-4 multisig can cancel immediately.",
        addedAt: "2026-11-19T10:00:00.000Z",
      },
    ],
    createdAt: "2026-11-19T10:00:00.000Z",
    updatedAt: "2026-11-20T14:30:00.000Z",
  },
  {
    id: "card-legal-banking",
    slug: "legal-banking-partner-onboarding",
    title: "Banking Partner Legal & Regulatory Card",
    department: "Legal",
    tagline:
      "Contractual obligations, segregated reserve clauses, regulatory gates, and active redlines.",
    summary:
      "Covers banking partner MCSA requirements, non-negotiable reserve clauses, and current legal redline status.",
    outOfScope:
      "Does not approve non-standard MSA amendments. Changes to indemnity, reserve segregation, or termination require General Counsel sign-off.",
    ownerId: "user-sarah",
    ownerName: "Sarah Chen",
    ownerEmail: "sarah@teamcheatsheet.com",
    ownerRole: "General Counsel",
    visibility: "org_stub_requestable",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-leg-1",
        name: "Standard Banking Partner Obligations",
        summary:
          "Partners must sign the MCSA with 1:1 bankruptcy-remote reserve segregation, daily balance attestation, and 15-minute incident notice.",
        details:
          "Three MCSA clauses are non-negotiable: (1) segregated FBO / bankruptcy-remote reserve accounts, (2) automated daily API attestation plus monthly independent accountant review, and (3) 15-minute incident notice on settlement halts or regulatory inquiries.",
        relatedConceptNames: [
          "Banking Partner Onboarding",
          "Active Legal Redlines",
        ],
      },
      {
        id: "concept-leg-2",
        name: "Banking Partner Onboarding",
        summary:
          "Requires KYB/AML clearance, money-transmission schedule review, and executed MCSA before mainnet minting.",
        details:
          "Mainnet minting stays disabled until Compliance KYB and the Reserve Segregation Opinion Letter are signed. Acme Regional Bank is awaiting outside bank counsel on Redline v3 of Schedule B (they requested 48h attestation instead of required same-day reporting).",
        relatedConceptNames: [
          "Standard Banking Partner Obligations",
          "Active Legal Redlines",
        ],
      },
      {
        id: "concept-leg-3",
        name: "Active Legal Redlines",
        summary:
          "Common partner redlines: liability caps, attestation windows, and smart contract upgrade notice periods.",
        details:
          "Schedule C commits that our 48-hour on-chain Timelock gives banking partners automated advance notice of any non-emergency smart contract upgrade, matching Engineering's 48h Timelock.",
        relatedConceptNames: ["Standard Banking Partner Obligations"],
      },
    ],
    rules: [
      {
        id: "rule-leg-1",
        title: "Separate regulatory non-negotiables from commercial terms",
        instruction:
          "Distinguish non-negotiable custodial rules (1:1 segregation, same-day attestation) from commercial fee tiers that BD can negotiate.",
        authoritySource: "Legal MCSA Playbook v4.2",
        conceptNames: [
          "Standard Banking Partner Obligations",
          "Banking Partner Onboarding",
        ],
      },
    ],
    exampleQuestions: [
      {
        id: "eq-leg-1",
        question:
          "What contractual obligations apply to a new banking partner?",
        whyItMatters:
          "Gives BD and leadership a fast checklist before pitching or negotiating.",
        investigationHint: "Check Standard Banking Partner Obligations.",
        conceptNames: ["Standard Banking Partner Obligations"],
      },
      {
        id: "eq-leg-2",
        question:
          "What legal items commonly hold up banking partner onboarding?",
        whyItMatters:
          "Surfaces Schedule B attestation redlines and KYB gates.",
        investigationHint:
          "Inspect Banking Partner Onboarding and Active Legal Redlines.",
        conceptNames: ["Banking Partner Onboarding", "Active Legal Redlines"],
      },
    ],
    toolConnectors: [
      {
        id: "conn-leg-drive",
        toolKey: "google_drive",
        name: "Google Drive & Docs",
        requirement: "optional",
        resources: [
          "Legal Shared Drive / Banking Partner MCSAs",
          "Legal Shared Drive / Redline Tracker 2026",
        ],
        whyNeeded:
          "Read the latest MCSA template and partner redline docs you have permission to view.",
        accessContactEmail: "sarah@teamcheatsheet.com",
      },
      {
        id: "conn-leg-sharepoint",
        toolKey: "sharepoint",
        name: "SharePoint & OneDrive",
        requirement: "optional",
        resources: ["Compliance Binder > Regulatory Opinions"],
        whyNeeded: "Holds executed regulatory opinions and state schedules.",
        accessContactEmail: "sarah@teamcheatsheet.com",
      },
    ],
    referenceDocs: [
      {
        id: "doc-leg-1",
        title: "Banking Partner MCSA Playbook Summary",
        docType: "playbook",
        content:
          "Standard MCSA turnaround is 10 business days. Reserve Segregation (Section 4) and Same-Day Attestation (Schedule B) cannot be waived. Acme Regional Bank is at Stage 3 Legal Review awaiting bank counsel sign-off on same-day attestation.",
        addedAt: "2026-11-19T12:00:00.000Z",
      },
    ],
    createdAt: "2026-11-19T12:00:00.000Z",
    updatedAt: "2026-11-20T09:00:00.000Z",
  },
  {
    id: "card-bd-partnerships",
    slug: "bd-partner-commercial-onboarding",
    title: "Banking Partnerships & Deal Desk Card",
    department: "Business Development",
    tagline:
      "Partner pipeline status, revenue-share guardrails, liquidity minimums, and go-live coordination.",
    summary:
      "Covers how banking partnerships move from LOI to launch, commercial pricing tiers, and current cross-team onboarding blockers.",
    outOfScope:
      "Exceptions below the $10M minimum reserve commitment require CFO + CEO approval.",
    ownerId: "user-elena",
    ownerName: "Elena Rostova",
    ownerEmail: "elena@teamcheatsheet.com",
    ownerRole: "VP of Business Development",
    visibility: "org_stub_requestable",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-bd-1",
        name: "Banking Partner Onboarding",
        summary:
          "Launch runs across 4 parallel tracks: Deal Desk sign-off, Legal MCSA, Bank IT mTLS certs, and $10M test settlement.",
        details:
          "Delays beyond 3 weeks usually sit at cross-team handoffs. Acme Regional Bank signed commercial terms 12 days ago and has a staged testnet vault; remaining blockers are (1) Acme IT issuing production mTLS certs and (2) Acme counsel approving Legal's Schedule B same-day attestation.",
        relatedConceptNames: ["Commercial Pricing & Liquidity Guardrails"],
      },
      {
        id: "concept-bd-2",
        name: "Commercial Pricing & Liquidity Guardrails",
        summary:
          "Institutional tier requires $10M initial liquidity; custom rebates require Deal Desk sign-off.",
        details:
          "Tier 1 Banks ($50M+ monthly volume) qualify for standard mint/burn fee waivers. Exclusivity clauses require Executive + Legal approval.",
        relatedConceptNames: ["Banking Partner Onboarding"],
      },
    ],
    rules: [
      {
        id: "rule-bd-1",
        title: "Break partner delays down by workstream owner",
        instruction:
          "Separate Commercial status, Legal redlines, and Engineering / Bank IT status so leadership can unblock the right owner.",
        authoritySource: "BD Launch Playbook",
        conceptNames: ["Banking Partner Onboarding"],
      },
    ],
    exampleQuestions: [
      {
        id: "eq-bd-1",
        question:
          "Why is onboarding this banking partner taking longer than expected?",
        whyItMatters:
          "Combines cleanly with Engineering and Legal cards for a complete cross-team status check.",
        investigationHint:
          "Cross-reference Banking Partner Onboarding across BD, Legal, and Engineering.",
        conceptNames: ["Banking Partner Onboarding"],
      },
    ],
    toolConnectors: [
      {
        id: "conn-bd-hubspot",
        toolKey: "hubspot",
        name: "HubSpot CRM",
        requirement: "optional",
        resources: ["Banking Partner Pipeline", "Institutional Deal Desk"],
        whyNeeded:
          "Pull live deal stage notes and target launch dates in Claude, ChatGPT, or Copilot.",
        accessContactEmail: "elena@teamcheatsheet.com",
      },
      {
        id: "conn-bd-slack",
        toolKey: "slack",
        name: "Slack",
        requirement: "optional",
        resources: ["#partner-launches", "#ext-acme-bank-onboarding"],
        whyNeeded: "Holds weekly partner launch standup updates.",
        accessContactEmail: "elena@teamcheatsheet.com",
      },
    ],
    referenceDocs: [],
    createdAt: "2026-11-19T15:00:00.000Z",
    updatedAt: "2026-11-20T11:00:00.000Z",
  },
  {
    id: "card-finance-controls",
    slug: "accounting-spend-and-treasury-controls",
    title: "Spend Approvals & Treasury Controls Card",
    department: "Accounting & Finance",
    tagline:
      "Vendor spend tiers, contract sign-off authority, invoice cutoffs, and reserve close.",
    summary:
      "Answers who approves vendor or campaign spend at each dollar threshold, procurement intake rules, and monthly close cutoffs.",
    outOfScope:
      "Excludes individual compensation and confidential board forecasts.",
    ownerId: "user-marcus",
    ownerName: "Marcus Vance",
    ownerEmail: "marcus@teamcheatsheet.com",
    ownerRole: "VP Finance & Controller",
    visibility: "org_stub_requestable",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-fin-1",
        name: "Vendor & Marketing Spend Approval Tiers",
        summary:
          "Under $5k: Dept Head; $5k-$25k: Dept Head + Finance; Over $25k: VP Finance + Legal; Over $100k: CFO + CEO.",
        details:
          "Submit Ramp Procurement intake before signing any contract. Thresholds apply to Total Contract Value (TCV), not monthly billing, so a $3k/month annual tool ($36k TCV) requires VP Finance + Legal approval.",
        relatedConceptNames: ["Monthly Close & Accrual Cutoffs"],
      },
      {
        id: "concept-fin-2",
        name: "Monthly Close & Accrual Cutoffs",
        summary:
          "Invoices and contractor hours close on Business Day 2; reserve reconciliation closes on Business Day 3.",
        details:
          "Unbilled vendor or audit work over $10k must be reported in #finance-accruals by Business Day 2 for GAAP period close.",
        relatedConceptNames: ["Vendor & Marketing Spend Approval Tiers"],
      },
    ],
    rules: [
      {
        id: "rule-fin-1",
        title: "Calculate Total Contract Value (TCV) for approval tiers",
        instruction:
          "Apply spend thresholds to full committed contract value (including auto-renewal minimums), never single-month cost.",
        authoritySource: "Global Procurement Policy v3.1",
        conceptNames: ["Vendor & Marketing Spend Approval Tiers"],
      },
    ],
    exampleQuestions: [
      {
        id: "eq-fin-1",
        question:
          "What approvals are needed for a vendor contract or campaign over $25,000?",
        whyItMatters:
          "Prevents unapproved commitments and procurement delays.",
        investigationHint: "Use Vendor & Marketing Spend Approval Tiers.",
        conceptNames: ["Vendor & Marketing Spend Approval Tiers"],
      },
    ],
    toolConnectors: [
      {
        id: "conn-fin-sharepoint",
        toolKey: "sharepoint",
        name: "SharePoint & OneDrive",
        requirement: "optional",
        resources: ["Finance Hub > Global Spend & Procurement Policy"],
        whyNeeded:
          "Holds full policy PDFs and vendor onboarding forms.",
        accessContactEmail: "marcus@teamcheatsheet.com",
      },
      {
        id: "conn-fin-erp",
        toolKey: "accounting_erp",
        name: "NetSuite / QuickBooks / Ramp",
        requirement: "optional",
        resources: ["Ramp Procurement Intake", "NetSuite Vendor Ledger"],
        whyNeeded:
          "Optional live check on whether a vendor PO is approved.",
        accessContactEmail: "marcus@teamcheatsheet.com",
      },
    ],
    referenceDocs: [],
    createdAt: "2026-11-19T16:00:00.000Z",
    updatedAt: "2026-11-20T12:00:00.000Z",
  },
];

/**
 * @notice Seeded private invitations linking demo employees to Capability Cards.
 */
export const SEED_INVITATIONS: CardInvitation[] = [
  {
    id: "inv-jeanne-eng",
    token: "invite-jeanne-smart-contracts-demo",
    cardId: "card-eng-smart-contracts",
    cardTitle: "Stablecoin & Bank Smart Contracts Card",
    cardDepartment: "Engineering",
    invitedEmail: "jeanne@teamcheatsheet.com",
    invitedName: "Jeanne Bardin",
    invitedByUserId: "user-james",
    invitedByName: "James Sangalli",
    status: "accepted",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: [],
    missingAccessConnectorIds: ["conn-eng-github"],
    activated: true,
    createdAt: "2026-11-20T15:00:00.000Z",
    acceptedAt: "2026-11-20T15:10:00.000Z",
  },
  {
    id: "inv-jeanne-legal",
    token: "invite-jeanne-legal-demo",
    cardId: "card-legal-banking",
    cardTitle: "Banking Partner Legal & Regulatory Card",
    cardDepartment: "Legal",
    invitedEmail: "jeanne@teamcheatsheet.com",
    invitedName: "Jeanne Bardin",
    invitedByUserId: "user-sarah",
    invitedByName: "Sarah Chen",
    status: "accepted",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: ["conn-leg-drive"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T15:20:00.000Z",
    acceptedAt: "2026-11-20T15:25:00.000Z",
  },
  {
    id: "inv-jeanne-bd",
    token: "invite-jeanne-bd-demo",
    cardId: "card-bd-partnerships",
    cardTitle: "Banking Partnerships & Deal Desk Card",
    cardDepartment: "Business Development",
    invitedEmail: "jeanne@teamcheatsheet.com",
    invitedName: "Jeanne Bardin",
    invitedByUserId: "user-elena",
    invitedByName: "Elena Rostova",
    status: "accepted",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: ["conn-bd-hubspot", "conn-bd-slack"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T15:30:00.000Z",
    acceptedAt: "2026-11-20T15:32:00.000Z",
  },
  {
    id: "inv-alex-eng",
    token: "invite-alex-eng-pending",
    cardId: "card-eng-smart-contracts",
    cardTitle: "Stablecoin & Bank Smart Contracts Card",
    cardDepartment: "Engineering",
    invitedEmail: "alex@teamcheatsheet.com",
    invitedName: "Alex Rivera (CEO)",
    invitedByUserId: "user-james",
    invitedByName: "James Sangalli",
    status: "pending",
    selectedPlatform: "chatgpt",
    completedConnectorIds: [],
    missingAccessConnectorIds: [],
    activated: false,
    createdAt: "2026-11-21T08:00:00.000Z",
  },
  {
    id: "inv-alex-legal",
    token: "invite-alex-legal-accepted",
    cardId: "card-legal-banking",
    cardTitle: "Banking Partner Legal & Regulatory Card",
    cardDepartment: "Legal",
    invitedEmail: "alex@teamcheatsheet.com",
    invitedName: "Alex Rivera (CEO)",
    invitedByUserId: "user-sarah",
    invitedByName: "Sarah Chen",
    status: "accepted",
    selectedPlatform: "chatgpt",
    completedConnectorIds: ["conn-leg-drive"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T10:00:00.000Z",
    acceptedAt: "2026-11-20T10:05:00.000Z",
  },
  {
    id: "inv-alex-bd",
    token: "invite-alex-bd-accepted",
    cardId: "card-bd-partnerships",
    cardTitle: "Banking Partnerships & Deal Desk Card",
    cardDepartment: "Business Development",
    invitedEmail: "alex@teamcheatsheet.com",
    invitedName: "Alex Rivera (CEO)",
    invitedByUserId: "user-elena",
    invitedByName: "Elena Rostova",
    status: "accepted",
    selectedPlatform: "chatgpt",
    completedConnectorIds: ["conn-bd-hubspot"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T10:00:00.000Z",
    acceptedAt: "2026-11-20T10:06:00.000Z",
  },
  {
    id: "inv-james-legal",
    token: "invite-james-legal-accepted",
    cardId: "card-legal-banking",
    cardTitle: "Banking Partner Legal & Regulatory Card",
    cardDepartment: "Legal",
    invitedEmail: "james@teamcheatsheet.com",
    invitedName: "James Sangalli",
    invitedByUserId: "user-sarah",
    invitedByName: "Sarah Chen",
    status: "accepted",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: ["conn-leg-drive"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T16:00:00.000Z",
    acceptedAt: "2026-11-20T16:05:00.000Z",
  },
  {
    id: "inv-james-bd",
    token: "invite-james-bd-accepted",
    cardId: "card-bd-partnerships",
    cardTitle: "Banking Partnerships & Deal Desk Card",
    cardDepartment: "Business Development",
    invitedEmail: "james@teamcheatsheet.com",
    invitedName: "James Sangalli",
    invitedByUserId: "user-elena",
    invitedByName: "Elena Rostova",
    status: "accepted",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: ["conn-bd-slack"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T16:10:00.000Z",
    acceptedAt: "2026-11-20T16:12:00.000Z",
  },
  {
    id: "inv-james-finance",
    token: "invite-james-finance-accepted",
    cardId: "card-finance-controls",
    cardTitle: "Spend Approvals & Treasury Controls Card",
    cardDepartment: "Accounting & Finance",
    invitedEmail: "james@teamcheatsheet.com",
    invitedName: "James Sangalli",
    invitedByUserId: "user-marcus",
    invitedByName: "Marcus Vance",
    status: "accepted",
    selectedPlatform: "claude_enterprise",
    completedConnectorIds: ["conn-fin-sharepoint"],
    missingAccessConnectorIds: [],
    activated: true,
    createdAt: "2026-11-20T16:15:00.000Z",
    acceptedAt: "2026-11-20T16:20:00.000Z",
  },
];

/**
 * @notice Seeded version snapshots demonstrating traceable card history.
 */
export const SEED_VERSIONS: CardVersion[] = [
  {
    id: "ver-eng-1",
    cardId: "card-eng-smart-contracts",
    version: 1,
    changeSummary:
      "Initial Engineering Card covering per-bank smart contract factory and mint/burn roles.",
    authorName: "James Sangalli",
    snapshot: {
      title: "Stablecoin & Bank Smart Contracts Card",
      summary:
        "Initial version covering per-bank isolated contracts and role-based minting.",
      conceptsCount: 3,
      rulesCount: 1,
      connectorsCount: 1,
      concepts: SEED_CARDS[0].concepts.slice(0, 3),
      rules: SEED_CARDS[0].rules.slice(0, 1),
      exampleQuestions: SEED_CARDS[0].exampleQuestions.slice(0, 2),
      toolConnectors: SEED_CARDS[0].toolConnectors.slice(0, 1),
    },
    createdAt: "2026-11-19T10:00:00.000Z",
  },
  {
    id: "ver-eng-2",
    cardId: "card-eng-smart-contracts",
    version: 2,
    changeSummary:
      "Added 48-hour Timelock + 3-of-5 Multisig upgrade security after Jeanne's Slack question.",
    authorName: "James Sangalli",
    snapshot: {
      title: "Stablecoin & Bank Smart Contracts Card",
      summary: SEED_CARDS[0].summary,
      conceptsCount: SEED_CARDS[0].concepts.length,
      rulesCount: SEED_CARDS[0].rules.length,
      connectorsCount: SEED_CARDS[0].toolConnectors.length,
      concepts: SEED_CARDS[0].concepts,
      rules: SEED_CARDS[0].rules,
      exampleQuestions: SEED_CARDS[0].exampleQuestions,
      toolConnectors: SEED_CARDS[0].toolConnectors,
    },
    createdAt: "2026-11-20T14:30:00.000Z",
  },
];

/**
 * @notice Seeded pending card improvement suggestions for the maintainer inbox.
 */
export const SEED_SUGGESTIONS: UpdateSuggestion[] = [
  {
    id: "sug-eng-1",
    cardId: "card-eng-smart-contracts",
    title: "Add 'Supported Blockchain Networks & Gas Sponsorship' concept",
    reason:
      "2 coworkers asked whether bank vaults run on Ethereum mainnet only or L2s as well.",
    sourceQuestion:
      "Are bank smart contracts deployed on Ethereum mainnet only or L2 chains too, and who pays gas?",
    suggestedByEmail: "jeanne@teamcheatsheet.com",
    suggestedConcept: {
      name: "Supported Chains & Relayer Gas Sponsorship",
      summary:
        "Bank vaults run on Ethereum Mainnet with optional whitelisted L2 bridges; our relayer sponsors gas automatically.",
      details:
        "Partner banks never custody ETH for gas. Our settlement-engine relayer sponsors gas fees automatically.",
      relatedConceptNames: [
        "Per-Bank Smart Contract Architecture",
        "Minting, Burning & Role Permissions",
      ],
    },
    suggestedQuestion: {
      question:
        "Which blockchains are bank contracts deployed on, and do banks hold ETH for gas?",
      whyItMatters:
        "Banks often ask Compliance and Ops whether they must custody ETH for fees.",
      investigationHint: "Check Supported Chains & Relayer Gas Sponsorship.",
      conceptNames: ["Supported Chains & Relayer Gas Sponsorship"],
    },
    status: "pending",
    createdAt: "2026-11-21T07:30:00.000Z",
  },
];

export const SEED_ACCESS_REQUESTS: AccessRequestItem[] = [];
