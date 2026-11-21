import {
  AccessRequestItem,
  CapabilityCard,
  CardInvitation,
  CardVersion,
  UpdateSuggestion,
  WorkUser,
} from "@/lib/types";

export const SEED_USERS: WorkUser[] = [
  {
    id: "user-james",
    name: "James Sangalli",
    email: "james@workbase.io",
    role: "Staff Smart Contract & Platform Engineer",
    department: "Engineering",
    personalMcpToken: "wb_mcp_james_demo_token_9f8a7b",
    createdAt: "2026-11-18T09:00:00.000Z",
  },
  {
    id: "user-jeanne",
    name: "Jeanne Bardin",
    email: "jeanne@workbase.io",
    role: "Banking Partnerships & Operations Lead",
    department: "Business Development",
    personalMcpToken: "wb_mcp_jeanne_demo_token_3c4d5e",
    createdAt: "2026-11-18T09:05:00.000Z",
  },
  {
    id: "user-sarah",
    name: "Sarah Chen",
    email: "sarah@workbase.io",
    role: "General Counsel",
    department: "Legal",
    personalMcpToken: "wb_mcp_sarah_demo_token_6e7f8a",
    createdAt: "2026-11-18T09:10:00.000Z",
  },
  {
    id: "user-elena",
    name: "Elena Rostova",
    email: "elena@workbase.io",
    role: "VP of Business Development",
    department: "Business Development",
    personalMcpToken: "wb_mcp_elena_demo_token_1a2b3c",
    createdAt: "2026-11-18T09:15:00.000Z",
  },
  {
    id: "user-marcus",
    name: "Marcus Vance",
    email: "marcus@workbase.io",
    role: "VP Finance & Controller",
    department: "Accounting & Finance",
    personalMcpToken: "wb_mcp_marcus_demo_token_4d5e6f",
    createdAt: "2026-11-18T09:20:00.000Z",
  },
  {
    id: "user-alex",
    name: "Alex Rivera",
    email: "alex@workbase.io",
    role: "Chief Executive Officer",
    department: "Executive",
    personalMcpToken: "wb_mcp_alex_demo_token_7g8h9i",
    createdAt: "2026-11-18T09:25:00.000Z",
  },
];

export const SEED_CARDS: CapabilityCard[] = [
  {
    id: "card-eng-smart-contracts",
    slug: "engineering-bank-smart-contracts",
    title: "Stablecoin & Bank Smart Contracts Card",
    department: "Engineering",
    tagline:
      "How per-bank smart contracts, token minting/burning, upgrade security, and settlement integrations work.",
    summary:
      "Created after repeated Slack questions about whether each banking partner uses the same smart contract or separate ones, and how upgrades and minting permissions are secured. Covers our shared token standard vs. per-bank isolated vault architecture, multisig + timelock upgrade security, and bank settlement APIs.",
    outOfScope:
      "Does not approve production contract deployments, share private signing keys, or cover commercial fee terms negotiated with banks (use the Legal and Business Development cards for contract terms).",
    ownerId: "user-james",
    ownerName: "James Sangalli",
    ownerEmail: "james@workbase.io",
    ownerRole: "Staff Smart Contract & Platform Engineer",
    visibility: "org_stub_requestable",
    status: "published",
    version: 2,
    concepts: [
      {
        id: "concept-eng-1",
        name: "Per-Bank Smart Contract Architecture",
        summary:
          "All banks run the exact same audited smart contract code template, deployed as separate isolated instances per bank via our BankFactory contract.",
        details:
          "We do NOT put all banks into one giant pooled vault contract, and we do NOT write custom Solidity code per bank. Instead, every onboarded banking partner gets its own dedicated BankSettlementVault proxy deployed from a single audited implementation template ('same code, separate isolated contract address and configuration per bank'). Each bank's instance has its own mint/burn daily cap, whitelisted settlement wallet, and pause switch, while settling into our canonical core token registry.",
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
          "Contracts use UUPS upgradeable proxies secured by a 3-of-5 hardware Multisig plus a mandatory 48-hour on-chain Timelock and guardian pause role.",
        details:
          "Yes, bank contracts are upgradeable via the OpenZeppelin UUPS proxy pattern—but no single engineer or compromised server can upgrade them. Any upgrade requires: (1) passing an external smart contract audit diff check, (2) 3-of-5 hardware wallet signatures on the Protocol Security Safe (held across Engineering, Security, and Executive officers), and (3) a 48-hour on-chain TimelockController delay where monitoring alerts fire before execution. An independent Security Guardian multisig can pause or cancel a queued upgrade instantly during the 48-hour window.",
        relatedConceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Minting, Burning & Role Permissions",
        ],
      },
      {
        id: "concept-eng-3",
        name: "Minting, Burning & Role Permissions",
        summary:
          "Automated settlement relayers can only mint within strict per-bank daily rate limits after verified fiat reserve webhooks; burning requires redemption escrow.",
        details:
          "Each bank's contract enforces granular AccessControl roles: MINTER_ROLE is held by the bank's isolated HSM-backed settlement service and is capped on-chain by a per-epoch (24h) mint ceiling. Minting above a bank's daily cap reverts automatically unless Treasury + Compliance co-sign an institutional limit increase. PAUSER_ROLE can freeze a single bank's vault in seconds without halting other banking partners.",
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
          "Technical bank onboarding takes ~5 days once sandbox API keys and compliance wallet screening are provided; stalls usually happen waiting on bank webhook mTLS certs.",
        details:
          "From an engineering standpoint, launching a new banking partner requires: (1) deploying their isolated BankSettlementVault proxy via BankFactory, (2) configuring their mTLS webhook certificates in settlement-engine, and (3) running end-to-end testnet mint/burn settlement drills. For Acme Regional Bank, sandbox contracts are already deployed—engineering is currently waiting on mTLS certificate exchange and Legal's final reserve-attestation schedule.",
        relatedConceptNames: ["Per-Bank Smart Contract Architecture"],
      },
    ],
    rules: [
      {
        id: "rule-eng-1",
        title: "Explain smart contracts in plain business language first",
        instruction:
          "When non-engineering teammates ask how our contracts work, lead with a clear everyday explanation ('same audited blueprint, separate isolated vault per bank') before mentioning Solidity contract names like BankFactory or UUPS proxies.",
        authoritySource: "Engineering Card Core Rules",
        conceptNames: [
          "Per-Bank Smart Contract Architecture",
          "Upgradeability & Timelock Security",
        ],
      },
      {
        id: "rule-eng-2",
        title:
          "Check contracts/ deployments config before quoting live caps or addresses",
        instruction:
          "If GitHub is connected and the user asks about a specific bank's live parameters or latest contract changes, verify against deployments/ and contracts/ in GitHub. If the user does not have GitHub access, state clearly that the architectural answer comes from James's approved Engineering Card and note that live repo verification requires GitHub read access.",
        authoritySource: "GitHub: workbase-org/bank-vault-contracts",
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
          "Do we use one smart contract or does each bank get its own smart contract—and how do we secure upgrades?",
        whyItMatters:
          "The exact Slack question that sparked Workbase—crucial for partnerships, legal risk, and executive conversations with banks.",
        investigationHint:
          "Combine Per-Bank Smart Contract Architecture and Upgradeability & Timelock Security, and verify repo details if GitHub is connected.",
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
          "Explains blast-radius isolation and HSM rate limits for institutional risk reviews.",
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
          "Clarifies technical setup time vs. external certificate or legal dependencies.",
        investigationHint: "Use Banking Partner Onboarding concept.",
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
          "workbase-org/bank-vault-contracts",
          "workbase-org/settlement-engine",
        ],
        whyNeeded:
          "Lets your AI inspect live Solidity contracts, upgrade timelock settings, and deployment configs directly if you have GitHub read access.",
        accessContactEmail: "james@workbase.io",
      },
      {
        id: "conn-eng-confluence",
        toolKey: "confluence",
        name: "Confluence",
        requirement: "optional",
        resources: ["SEC (Smart Contract Audits & Security Runbooks)"],
        whyNeeded:
          "Contains external audit PDFs and multisig ceremony checklists.",
        accessContactEmail: "james@workbase.io",
      },
    ],
    referenceDocs: [
      {
        id: "doc-eng-1",
        title: "Bank Vault Architecture & Security Brief (Approved Summary)",
        docType: "repo_summary",
        content:
          "Architecture Summary (Approved by James Sangalli): 1) Codebase: Single audited BankSettlementVault implementation contract (Solidity 0.8.26, OpenZeppelin UUPSUpgradeable + AccessControlDefaultAdminRules). 2) Deployment Model: BankFactory deploys a dedicated ERC1967Proxy per banking partner so state, daily mint caps, and pause switches are strictly isolated per bank. 3) Upgrade Governance: Upgrades must be proposed by 3-of-5 Protocol Security Safe signers and wait 48 hours in TimelockController; Security Guardian 2-of-4 multisig can cancel or pause immediately.",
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
      "Contractual obligations, segregated reserve clauses, regulatory approvals, and active partner redlines.",
    summary:
      "Helps Executive, BD, and Engineering teammates check which legal agreements and regulatory rules apply to banking partners, what clauses are non-negotiable, and why a partner agreement may still be in legal review.",
    outOfScope:
      "Does not constitute formal sign-off to execute a non-standard MSA amendment—any change to indemnity, reserve segregation, or termination windows requires General Counsel signature.",
    ownerId: "user-sarah",
    ownerName: "Sarah Chen",
    ownerEmail: "sarah@workbase.io",
    ownerRole: "General Counsel",
    visibility: "org_stub_requestable",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-leg-1",
        name: "Standard Banking Partner Obligations",
        summary:
          "Every banking partner must sign the Master custodial & Settlement Agreement (MCSA) with 1:1 bankruptcy-remote reserve segregation, daily balance attestation, and 15-minute incident notice.",
        details:
          "Three clauses in our Banking Partner MCSA are strictly non-negotiable under our regulatory framework: (1) Customer and reserve funds must sit in segregated FBO / bankruptcy-remote accounts never commingled with bank operating balance sheets; (2) Automated daily API attestation plus monthly independent accountant verification; (3) Immediate notification (within 15 minutes) of any core wire/settlement halt or regulatory inquiry.",
        relatedConceptNames: [
          "Banking Partner Onboarding",
          "Active Legal Redlines",
        ],
      },
      {
        id: "concept-leg-2",
        name: "Banking Partner Onboarding",
        summary:
          "Legal onboarding requires KYB/AML clearance, NYDFS/state money-transmission schedule review, and executed MCSA before production minting keys are enabled.",
        details:
          "No banking partner may move from testnet to mainnet minting until Legal marks both Compliance KYB and the Reserve Segregation Opinion Letter complete. Currently, Acme Regional Bank's onboarding is waiting on outside bank counsel to return Redline v3 of Schedule B (daily reserve attestation SLA—they requested 48h reporting instead of same-day, which Legal pushed back on).",
        relatedConceptNames: [
          "Standard Banking Partner Obligations",
          "Active Legal Redlines",
        ],
      },
      {
        id: "concept-leg-3",
        name: "Active Legal Redlines",
        summary:
          "Tracks common partner redline bottlenecks: liability caps, SLA reporting windows, and smart contract upgrade notice periods.",
        details:
          "Banks frequently ask whether we can change smart contract logic without warning them. Legal's standard Schedule C commits that our 48-hour on-chain Timelock gives institutional partners automated advance notice of any non-emergency smart contract upgrade—aligning directly with Engineering's 48-hour Timelock design.",
        relatedConceptNames: ["Standard Banking Partner Obligations"],
      },
    ],
    rules: [
      {
        id: "rule-leg-1",
        title:
          "Distinguish non-negotiable regulatory clauses from commercial terms",
        instruction:
          "Always separate regulatory/custodial non-negotiables (1:1 bankruptcy-remote segregation, same-day reserve attestation) from commercial terms (fee splits or volume tiers) that BD can negotiate.",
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
          "Gives BD and Executives an instant checklist before pitching or negotiating with a bank.",
        investigationHint: "Check Standard Banking Partner Obligations.",
        conceptNames: ["Standard Banking Partner Obligations"],
      },
      {
        id: "eq-leg-2",
        question:
          "What legal items commonly hold up banking partner onboarding?",
        whyItMatters:
          "Surfaces Schedule B attestation redlines and KYB/Opinion Letter gates.",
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
          "Lets Claude Enterprise or ChatGPT read the latest MCSA template and partner-specific redline docs you have permission to view.",
        accessContactEmail: "sarah@workbase.io",
      },
      {
        id: "conn-leg-sharepoint",
        toolKey: "sharepoint",
        name: "SharePoint & OneDrive",
        requirement: "optional",
        resources: ["Compliance Binder > Regulatory Opinions"],
        whyNeeded: "Holds executed regulatory opinions and state schedules.",
        accessContactEmail: "sarah@workbase.io",
      },
    ],
    referenceDocs: [
      {
        id: "doc-leg-1",
        title: "Banking Partner MCSA Playbook Summary",
        docType: "playbook",
        content:
          "Approved Legal Summary: Standard MCSA turnaround is 10 business days. Redlines touching Reserve Segregation (Section 4) or Same-Day Attestation (Schedule B) cannot be waived. Note on Acme Regional Bank: Held at Stage 3 Legal Review awaiting bank counsel sign-off on same-day attestation wording.",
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
      "Explains how banking and distribution partnerships progress from LOI to mainnet launch, commercial pricing tiers, and current partner onboarding blockers across teams.",
    outOfScope:
      "Does not grant exceptions to minimum reserve commitments below $10M without CFO + CEO approval.",
    ownerId: "user-elena",
    ownerName: "Elena Rostova",
    ownerEmail: "elena@workbase.io",
    ownerRole: "VP of Business Development",
    visibility: "org_stub_requestable",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-bd-1",
        name: "Banking Partner Onboarding",
        summary:
          "Commercial launch requires 4 parallel tracks: Deal Desk pricing sign-off, Legal MCSA, Bank IT mTLS cert delivery, and initial $10M test settlement.",
        details:
          "When bank onboarding takes longer than the target 3 weeks, the bottleneck is almost always cross-team handoffs: for example, Acme Regional Bank signed commercial terms 12 days ago, Engineering already staged their isolated vault contract on testnet, and the remaining blockers are (1) Acme's IT security team issuing production mTLS webhook certs and (2) Acme's outside counsel finalizing Legal's Schedule B same-day reserve attestation clause.",
        relatedConceptNames: ["Commercial Pricing & Liquidity Guardrails"],
      },
      {
        id: "concept-bd-2",
        name: "Commercial Pricing & Liquidity Guardrails",
        summary:
          "Standard institutional tier requires $10M initial settlement liquidity; custom basis-point rebates require Deal Desk sign-off.",
        details:
          "Tier 1 Banks ($50M+ monthly volume) qualify for standard platform fee waivers on mint/burn settlement. Any custom exclusivity clause is prohibited without Executive + Legal review.",
        relatedConceptNames: ["Banking Partner Onboarding"],
      },
    ],
    rules: [
      {
        id: "rule-bd-1",
        title: "Always break partner delays down by workstream owner",
        instruction:
          "When asked why a partner launch is delayed, clearly separate Commercial status, Legal redline status, and Engineering/Bank IT integration status so leadership knows exactly how to unblock it.",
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
          "Works even better when combined with Engineering and Legal cards to give a full 360-degree answer.",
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
          "Lets Claude Enterprise, ChatGPT, or Copilot pull live deal stage notes and target launch dates.",
        accessContactEmail: "elena@workbase.io",
      },
      {
        id: "conn-bd-slack",
        toolKey: "slack",
        name: "Slack",
        requirement: "optional",
        resources: ["#partner-launches", "#ext-acme-bank-onboarding"],
        whyNeeded: "Contains weekly partner launch standup updates.",
        accessContactEmail: "elena@workbase.io",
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
      "Vendor spend approval tiers, contract sign-off authority, invoice cutoff dates, and reserve reconciliation.",
    summary:
      "Gives every department clear answers on how much spend requires manager vs. CFO approval, procurement steps before signing software/agency contracts, and monthly accounting close cutoffs.",
    outOfScope:
      "Does not expose individual employee compensation or confidential board financial forecasts.",
    ownerId: "user-marcus",
    ownerName: "Marcus Vance",
    ownerEmail: "marcus@workbase.io",
    ownerRole: "VP Finance & Controller",
    visibility: "org_stub_requestable",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-fin-1",
        name: "Vendor & Marketing Spend Approval Tiers",
        summary:
          "Under $5k: Dept Head; $5k–$25k: Dept Head + Finance Partner; Over $25k: VP Finance + Legal security/terms check; Over $100k: CFO + CEO dual approval.",
        details:
          "All new vendor or marketing commitments must be entered in Ramp Procurement BEFORE a contract is signed. Multi-year contracts are evaluated on total contract value (TCV), not monthly cost—so a $3k/month annual tool ($36k TCV) requires the >$25k VP Finance + Legal review tier.",
        relatedConceptNames: ["Monthly Close & Accrual Cutoffs"],
      },
      {
        id: "concept-fin-2",
        name: "Monthly Close & Accrual Cutoffs",
        summary:
          "Vendor invoices and contractor hours are due by the 2nd business day of each month; reserve reconciliation closes on BD3.",
        details:
          "Marketing event spend or engineering cloud/audit invoices over $10k incurred in a month without an invoice yet must be reported to #finance-accruals by Business Day 2 so GAAP expenses land in the right period.",
        relatedConceptNames: ["Vendor & Marketing Spend Approval Tiers"],
      },
    ],
    rules: [
      {
        id: "rule-fin-1",
        title: "Always calculate Total Contract Value (TCV) for approval tiers",
        instruction:
          "Remind teammates that approval thresholds apply to full committed contract value (including auto-renewal minimums), not single-month billing.",
        authoritySource: "Global Procurement & Spend Policy v3.1",
        conceptNames: ["Vendor & Marketing Spend Approval Tiers"],
      },
    ],
    exampleQuestions: [
      {
        id: "eq-fin-1",
        question:
          "What is the approval process for a new marketing campaign or vendor contract over $25,000?",
        whyItMatters:
          "Prevents unauthorized commitments and procurement bottlenecks.",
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
          "Contains full policy PDFs and vendor onboarding forms for Copilot / Claude / ChatGPT.",
        accessContactEmail: "marcus@workbase.io",
      },
      {
        id: "conn-fin-erp",
        toolKey: "accounting_erp",
        name: "NetSuite / QuickBooks / Ramp",
        requirement: "optional",
        resources: ["Ramp Procurement Intake", "NetSuite Vendor Ledger"],
        whyNeeded:
          "Optional live check on whether a specific vendor PO is already approved.",
        accessContactEmail: "marcus@workbase.io",
      },
    ],
    referenceDocs: [],
    createdAt: "2026-11-19T16:00:00.000Z",
    updatedAt: "2026-11-20T12:00:00.000Z",
  },
];

export const SEED_INVITATIONS: CardInvitation[] = [
  {
    id: "inv-jeanne-eng",
    token: "invite-jeanne-smart-contracts-demo",
    cardId: "card-eng-smart-contracts",
    cardTitle: "Stablecoin & Bank Smart Contracts Card",
    cardDepartment: "Engineering",
    invitedEmail: "jeanne@workbase.io",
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
    invitedEmail: "jeanne@workbase.io",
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
    invitedEmail: "jeanne@workbase.io",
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
    invitedEmail: "alex@workbase.io",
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
    invitedEmail: "alex@workbase.io",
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
    invitedEmail: "alex@workbase.io",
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
    invitedEmail: "james@workbase.io",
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
    invitedEmail: "james@workbase.io",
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
    invitedEmail: "james@workbase.io",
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

export const SEED_VERSIONS: CardVersion[] = [
  {
    id: "ver-eng-1",
    cardId: "card-eng-smart-contracts",
    version: 1,
    changeSummary:
      "Initial Engineering Card created via AI interview covering per-bank smart contract factory and mint/burn permissions.",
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
      "Added 48-hour Timelock + 3-of-5 Multisig upgrade security explanation after Jeanne's Slack question.",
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

export const SEED_SUGGESTIONS: UpdateSuggestion[] = [
  {
    id: "sug-eng-1",
    cardId: "card-eng-smart-contracts",
    title: "Add 'Supported Blockchain Networks & Gas Sponsorship' concept",
    reason:
      "2 coworkers asked whether bank vaults are deployed only on Ethereum mainnet or also on Base / Arbitrum L2s, which is not yet explicitly covered on the card.",
    sourceQuestion:
      "Are bank smart contracts deployed on Ethereum mainnet only or L2 chains as well, and who pays gas for minting?",
    suggestedByEmail: "jeanne@workbase.io",
    suggestedConcept: {
      name: "Supported Chains & Relayer Gas Sponsorship",
      summary:
        "Bank vaults are deployed primarily on Ethereum Mainnet with optional whitelisted L2 settlement bridges; our relayer sponsors gas fees automatically.",
      details:
        "Partner banks never hold ETH for gas. Our settlement-engine relayer pays network gas fees and recoups costs via standard platform settlement schedules.",
      relatedConceptNames: [
        "Per-Bank Smart Contract Architecture",
        "Minting, Burning & Role Permissions",
      ],
    },
    suggestedQuestion: {
      question:
        "Which blockchains are bank contracts deployed on, and do banks have to hold crypto to pay gas fees?",
      whyItMatters:
        "Banks frequently ask Compliance & Ops if they have to custody ETH for transaction fees.",
      investigationHint: "Check Supported Chains & Relayer Gas Sponsorship.",
      conceptNames: ["Supported Chains & Relayer Gas Sponsorship"],
    },
    status: "pending",
    createdAt: "2026-11-21T07:30:00.000Z",
  },
];

export const SEED_ACCESS_REQUESTS: AccessRequestItem[] = [];
