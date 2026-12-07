/**
 * @title Guided intake script, source ranking, and knowledge card
 * @notice Department picks the questions. Confirmed files are tagged onto the facts they feed.
 */

import type { CardVisibility, Department, ToolKey } from "@/lib/types";

export const INTAKE_TOPICS = [
  "job",
  "ownership",
  "contacts",
  "dependents",
  "systems",
] as const;

export type IntakeTopic = (typeof INTAKE_TOPICS)[number];

export type GuidedDepartmentId =
  | "Engineering"
  | "Legal"
  | "Business Development"
  | "Accounting & Finance"
  | "Product & Design"
  | "Marketing"
  | "Operations"
  | "Executive"
  | "Custom";

export type SourceProvider = "github" | "google_drive";

export const PAYOFF_LINE =
  "This is slower than a normal signup on purpose. A job title disappears when someone leaves. The point of these questions is a knowledge card the team and its AI can still use.";

export const GUIDED_DEPARTMENTS: Array<{
  id: GuidedDepartmentId;
  label: string;
  hint: string;
}> = [
  {
    id: "Engineering",
    label: "Engineering",
    hint: "Systems, repos, and what breaks when you are out",
  },
  {
    id: "Business Development",
    label: "Business development",
    hint: "Deals, partners, and where those contacts come from",
  },
  {
    id: "Marketing",
    label: "Marketing",
    hint: "Positioning, claims, and the story the rest of the company retells",
  },
  {
    id: "Legal",
    label: "Legal",
    hint: "Agreements, redlines, and who is waiting on a yes",
  },
  {
    id: "Accounting & Finance",
    label: "Finance",
    hint: "Spend, close, and which numbers people treat as yours",
  },
  {
    id: "Product & Design",
    label: "Product & design",
    hint: "What you will build, and what you will not",
  },
  {
    id: "Operations",
    label: "Operations",
    hint: "The processes that only run because you run them",
  },
  {
    id: "Executive",
    label: "Executive",
    hint: "Decisions, goals, and who is steering by them",
  },
  {
    id: "Custom",
    label: "Something else",
    hint: "Name the function and we will ask from there",
  },
];

interface TopicScript {
  prompt: string;
  shortNudge: string;
  sourcePause: boolean;
  keywords: string[];
}

const TOPIC_LABEL: Record<IntakeTopic, string> = {
  job: "The job",
  ownership: "In charge of",
  contacts: "Where contacts come from",
  dependents: "Who depends on them",
  systems: "Systems they own",
};

const SCRIPTS: Record<
  GuidedDepartmentId,
  Record<IntakeTopic, TopicScript>
> = {
  Engineering: {
    job: {
      prompt:
        "Skip the title. What work actually lands on you in a normal week?",
      shortNudge:
        "Give me the work, not the ladder. What do people put on your desk?",
      sourcePause: false,
      keywords: ["service", "api", "backend", "frontend", "oncall"],
    },
    ownership: {
      prompt:
        "At a high level, what are you in charge of — a product area, a platform, an on-call slice?",
      shortNudge:
        "Name the area. What would a teammate say you are responsible for?",
      sourcePause: false,
      keywords: ["platform", "service", "architecture"],
    },
    contacts: {
      prompt:
        "When someone needs engineering, where do they come from? Another team, a customer, a partner, an incident?",
      shortNudge:
        "Who shows up, and where does that request start — Slack, a ticket, a customer?",
      sourcePause: true,
      keywords: ["incident", "ticket", "customer", "partner", "slack"],
    },
    dependents: {
      prompt:
        "Who is stuck if you are out? Which teams, and what are they waiting on you for?",
      shortNudge:
        "Name a team and the thing they cannot finish without you.",
      sourcePause: false,
      keywords: ["deploy", "review", "oncall"],
    },
    systems: {
      prompt:
        "Which systems do you own? Name the services, repos, or pipelines people should treat as yours.",
      shortNudge:
        "Name at least one repo or service that is yours, even if you share it.",
      sourcePause: true,
      keywords: ["repo", "service", "pipeline", "api", "deploy", "readme"],
    },
  },
  "Business Development": {
    job: {
      prompt:
        "Are you closing deals, opening partnerships, or both? What does a normal week look like?",
      shortNudge:
        "Deals, partners, or both — and what you spend the week doing.",
      sourcePause: false,
      keywords: ["deal", "partner", "pipeline", "account"],
    },
    ownership: {
      prompt:
        "What slice are you in charge of — a segment, a region, a motion, a set of accounts?",
      shortNudge: "Which accounts or motion are actually yours?",
      sourcePause: false,
      keywords: ["segment", "region", "account", "enterprise"],
    },
    contacts: {
      prompt:
        "Where do your contacts come from? Inbound, a partner, an event, a founder intro, an existing customer?",
      shortNudge:
        "Name the source. How does a new name usually arrive on your list?",
      sourcePause: true,
      keywords: ["partner", "pipeline", "intro", "inbound", "account", "crm"],
    },
    dependents: {
      prompt:
        "Who depends on you to move a deal — legal, finance, engineering, the customer?",
      shortNudge: "Who stalls when your context is only in your head?",
      sourcePause: false,
      keywords: ["legal", "pricing", "customer", "handoff"],
    },
    systems: {
      prompt:
        "Which systems hold the truth — the CRM, a proposal folder, a pricing sheet, a partner tracker?",
      shortNudge: "Name the folder or tool a teammate should open first.",
      sourcePause: true,
      keywords: ["crm", "proposal", "pricing", "hubspot", "salesforce", "sheet"],
    },
  },
  Marketing: {
    job: {
      prompt:
        "What part of marketing is yours — positioning, campaigns, content, brand, or growth?",
      shortNudge: "Which of those do people actually come to you for?",
      sourcePause: false,
      keywords: ["positioning", "campaign", "brand", "content"],
    },
    ownership: {
      prompt: "What are you accountable for when something ships to the market?",
      shortNudge: "What goes out with your name on it, even if others write it?",
      sourcePause: false,
      keywords: ["launch", "claims", "messaging"],
    },
    contacts: {
      prompt:
        "Who hands you work, and who do you hand it to — sales, product, founders, an agency?",
      shortNudge: "Where do requests start, and who is waiting on the answer?",
      sourcePause: true,
      keywords: ["sales", "product", "agency", "campaign", "brief"],
    },
    dependents: {
      prompt:
        "Who will publish the wrong thing if your context is not written down?",
      shortNudge: "Name the team that retells the story when you are not in the room.",
      sourcePause: false,
      keywords: ["sales", "claims", "enablement"],
    },
    systems: {
      prompt:
        "Where does the current story live — a messaging doc, a brand folder, a launch tracker?",
      shortNudge: "Point at the file people should trust over an old deck.",
      sourcePause: true,
      keywords: ["messaging", "positioning", "brand", "launch", "claims"],
    },
  },
  Legal: {
    job: {
      prompt: "What kind of legal work do you actually cover here?",
      shortNudge: "Contracts, product, privacy, employment — which ones are yours?",
      sourcePause: false,
      keywords: ["contract", "privacy", "commercial", "compliance"],
    },
    ownership: {
      prompt:
        "Which agreements, policies, or risk calls are yours to make or to block?",
      shortNudge: "What can you approve, and what do you stop?",
      sourcePause: false,
      keywords: ["nda", "msa", "policy", "redline"],
    },
    contacts: {
      prompt: "Who brings you work, and how does it usually arrive?",
      shortNudge: "Sales, a vendor, a founder — where does the request start?",
      sourcePause: true,
      keywords: ["sales", "vendor", "contract", "request"],
    },
    dependents: {
      prompt: "Who is waiting on you before they can promise something externally?",
      shortNudge: "Who cannot send the email until you have said yes?",
      sourcePause: false,
      keywords: ["sales", "promise", "customer"],
    },
    systems: {
      prompt: "Where do the live templates and signed agreements actually sit?",
      shortNudge: "Name the folder that is current, not the archive.",
      sourcePause: true,
      keywords: ["contract", "template", "nda", "msa", "dpa", "policy"],
    },
  },
  "Accounting & Finance": {
    job: {
      prompt:
        "What part of the money do you own — spend, close, billing, or planning?",
      shortNudge: "Which of those is the job, in practice?",
      sourcePause: false,
      keywords: ["spend", "close", "billing", "forecast"],
    },
    ownership: {
      prompt: "What decisions can you make, and what has to go past you?",
      shortNudge: "Name a decision that stops until you see it.",
      sourcePause: false,
      keywords: ["approval", "budget", "threshold"],
    },
    contacts: {
      prompt:
        "Who asks you for money or for a number, and where do those requests start?",
      shortNudge: "Which teams ask, and is it a form, a sheet, or a message?",
      sourcePause: true,
      keywords: ["vendor", "budget", "request", "manager"],
    },
    dependents: {
      prompt: "Who is blocked when an approval or a figure only lives with you?",
      shortNudge: "Who cannot proceed without a number you have not written down?",
      sourcePause: false,
      keywords: ["approval", "vendor", "close"],
    },
    systems: {
      prompt:
        "Which systems are the source of truth — the ledger, a budget sheet, a procurement tool?",
      shortNudge: "Name the one file or system people should trust.",
      sourcePause: true,
      keywords: ["budget", "invoice", "ledger", "procurement", "forecast"],
    },
  },
  "Product & Design": {
    job: {
      prompt: "What product surface are you responsible for?",
      shortNudge: "Which part of the product do people mean when they say your name?",
      sourcePause: false,
      keywords: ["product", "surface", "feature"],
    },
    ownership: {
      prompt: "What calls are yours — scope, priority, and what we will not build?",
      shortNudge: "What do you get to decide, and what do you refuse?",
      sourcePause: false,
      keywords: ["scope", "priority", "roadmap"],
    },
    contacts: {
      prompt: "Where do requests and research come from?",
      shortNudge: "Customers, sales, support, or a research folder — which one?",
      sourcePause: true,
      keywords: ["research", "customer", "sales", "request"],
    },
    dependents: {
      prompt: "Which teams ship the wrong thing if they guess instead of asking you?",
      shortNudge: "Engineering, marketing, or someone else — who guesses?",
      sourcePause: false,
      keywords: ["engineering", "design", "marketing"],
    },
    systems: {
      prompt: "Where do specs, research, and the roadmap actually live?",
      shortNudge: "Name the doc or tracker that is current.",
      sourcePause: true,
      keywords: ["spec", "prd", "roadmap", "research", "design"],
    },
  },
  Operations: {
    job: {
      prompt:
        "What does operations mean in your job — people, vendors, IT, or internal process?",
      shortNudge: "Which of those is the actual work?",
      sourcePause: false,
      keywords: ["vendor", "people", "process", "it"],
    },
    ownership: {
      prompt: "What runs because you run it?",
      shortNudge: "Name a process that stalls when you do not touch it.",
      sourcePause: false,
      keywords: ["runbook", "onboarding", "vendor"],
    },
    contacts: {
      prompt: "Who shows up with requests, and where do those requests originate?",
      shortNudge: "Which team asks, and through which channel?",
      sourcePause: true,
      keywords: ["request", "ticket", "team", "vendor"],
    },
    dependents: {
      prompt: "Who cannot start work until you have set something up?",
      shortNudge: "New hires, a vendor, a team — who is waiting?",
      sourcePause: false,
      keywords: ["access", "onboarding", "vendor"],
    },
    systems: {
      prompt: "Which tools or runbooks are yours to keep true?",
      shortNudge: "Name the runbook or tracker people should open.",
      sourcePause: true,
      keywords: ["runbook", "onboarding", "access", "vendor", "policy"],
    },
  },
  Executive: {
    job: {
      prompt: "What are you personally on the hook for this quarter?",
      shortNudge: "Not the company mission — the outcome with your name on it.",
      sourcePause: false,
      keywords: ["goal", "quarter", "revenue"],
    },
    ownership: {
      prompt: "Which decisions should not happen without you?",
      shortNudge: "Name a decision other people escalate to you.",
      sourcePause: false,
      keywords: ["decision", "approval", "priority"],
    },
    contacts: {
      prompt:
        "Where does the information you rely on come from — which leaders, which reports?",
      shortNudge: "Who briefs you, and which report do you actually read?",
      sourcePause: true,
      keywords: ["report", "board", "leader", "metrics"],
    },
    dependents: {
      prompt:
        "Who is steering by your priorities, and what do they need from you in writing?",
      shortNudge: "Which team is guessing your priorities right now?",
      sourcePause: false,
      keywords: ["priority", "team", "goal"],
    },
    systems: {
      prompt: "Where do goals, metrics, and board materials live?",
      shortNudge: "Name the deck or tracker that is the current one.",
      sourcePause: true,
      keywords: ["okr", "board", "metrics", "strategy", "goals"],
    },
  },
  Custom: {
    job: {
      prompt: "What do you actually do here, in plain language?",
      shortNudge: "One or two sentences on the work, not the title.",
      sourcePause: false,
      keywords: ["work", "team", "process"],
    },
    ownership: {
      prompt: "What are you in charge of at a high level?",
      shortNudge: "What would fall over if you stopped owning it?",
      sourcePause: false,
      keywords: ["own", "responsible", "accountable"],
    },
    contacts: {
      prompt: "Where do the people you work with come from?",
      shortNudge: "How does a new request or contact usually arrive?",
      sourcePause: true,
      keywords: ["contact", "request", "customer", "team"],
    },
    dependents: {
      prompt: "Who depends on you, and for what?",
      shortNudge: "Name who is blocked when this only lives with you.",
      sourcePause: false,
      keywords: ["team", "blocked", "handoff"],
    },
    systems: {
      prompt: "Which systems, folders, or tools do you own?",
      shortNudge: "Name the place a teammate should look first.",
      sourcePause: true,
      keywords: ["folder", "tool", "doc", "system", "tracker"],
    },
  },
};

const DEPARTMENT_KEYWORDS: Record<GuidedDepartmentId, string[]> = {
  Engineering: ["repo", "service", "api", "infra", "deploy", "readme", "backend"],
  "Business Development": [
    "partner",
    "pipeline",
    "proposal",
    "pricing",
    "account",
    "deal",
  ],
  Marketing: ["messaging", "positioning", "brand", "campaign", "launch", "claims"],
  Legal: ["contract", "nda", "msa", "policy", "redline", "dpa"],
  "Accounting & Finance": [
    "budget",
    "invoice",
    "spend",
    "close",
    "forecast",
    "procurement",
  ],
  "Product & Design": ["spec", "roadmap", "prd", "research", "design"],
  Operations: ["runbook", "onboarding", "vendor", "policy", "access"],
  Executive: ["okr", "board", "goals", "metrics", "strategy"],
  Custom: ["doc", "tracker", "folder", "process"],
};

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "you",
  "your",
  "what",
  "who",
  "how",
  "our",
  "they",
  "them",
  "not",
  "but",
  "into",
  "about",
]);

export interface AnswerRecord {
  topic: IntakeTopic;
  prompt: string;
  text: string;
}

export interface GuidedIntakeState {
  departmentId: GuidedDepartmentId | null;
  departmentLabel: string;
  phase: "department" | "interview" | "sources" | "card";
  topicIndex: number;
  pendingFollowUp: boolean;
  draftShort: string;
  answers: AnswerRecord[];
  confirmed: RankedSource[];
}

export interface SourceCandidate {
  id: string;
  provider: SourceProvider;
  label: string;
  target: string;
  detail?: string;
}

export interface RankedSource extends SourceCandidate {
  score: number;
  whyLikely: string;
  feedTag: string;
  tiedTo: string;
}

export interface KnowledgeSourceTag {
  provider: "interview" | SourceProvider;
  label: string;
  target?: string;
}

export interface KnowledgeFact {
  id: string;
  topic: IntakeTopic;
  topicLabel: string;
  text: string;
  department: string;
  sources: KnowledgeSourceTag[];
}

export interface KnowledgeCardModel {
  title: string;
  department: string;
  ownerName: string;
  summary: string;
  payoffNote: string;
  facts: KnowledgeFact[];
  sources: RankedSource[];
}

export interface ChatLine {
  role: "user" | "assistant";
  text: string;
}

export function emptyIntakeState(): GuidedIntakeState {
  return {
    departmentId: null,
    departmentLabel: "",
    phase: "department",
    topicIndex: 0,
    pendingFollowUp: false,
    draftShort: "",
    answers: [],
    confirmed: [],
  };
}

export function chooseDepartment(
  id: GuidedDepartmentId,
  customLabel?: string,
): GuidedIntakeState {
  const preset = GUIDED_DEPARTMENTS.find((item) => item.id === id);
  const label =
    id === "Custom"
      ? customLabel?.trim() || "Custom"
      : preset?.label || id;
  return {
    ...emptyIntakeState(),
    departmentId: id,
    departmentLabel: label,
    phase: "interview",
  };
}

export function topicAt(index: number): IntakeTopic | null {
  return INTAKE_TOPICS[index] ?? null;
}

export function questionFor(
  departmentId: GuidedDepartmentId,
  topic: IntakeTopic,
): string {
  return SCRIPTS[departmentId][topic].prompt;
}

function scriptFor(state: GuidedIntakeState, topic: IntakeTopic): TopicScript {
  const id = state.departmentId ?? "Custom";
  return SCRIPTS[id][topic];
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function openingLine(state: GuidedIntakeState): string {
  const id = state.departmentId ?? "Custom";
  return `${PAYOFF_LINE}\n\n${questionFor(id, "job")}`;
}

export function followOnLines(state: GuidedIntakeState): ChatLine[] {
  const lines: ChatLine[] = [];
  state.answers.forEach((answer, index) => {
    lines.push({ role: "user", text: answer.text });
    const next = state.answers[index + 1];
    if (next) {
      lines.push({ role: "assistant", text: next.prompt });
      return;
    }
    if (state.pendingFollowUp) {
      const topic = topicAt(state.topicIndex);
      if (topic) {
        lines.push({
          role: "assistant",
          text: scriptFor(state, topic).prompt,
        });
      }
      return;
    }
    if (state.phase === "interview") {
      const topic = topicAt(state.topicIndex);
      if (topic) {
        lines.push({
          role: "assistant",
          text: scriptFor(state, topic).prompt,
        });
      }
      return;
    }
    if (state.phase === "sources") {
      lines.push({
        role: "assistant",
        text: "Before the next question: these files look like they answer what you just said. Confirm the ones that do, or tell me where to look instead. This is a short list, not a file browser.",
      });
    }
  });

  if (state.pendingFollowUp && state.draftShort) {
    const topic = topicAt(state.topicIndex);
    lines.push({ role: "user", text: state.draftShort });
    if (topic) {
      lines.push({
        role: "assistant",
        text: scriptFor(state, topic).shortNudge,
      });
    }
  }
  return lines;
}

export function acceptUtterance(
  state: GuidedIntakeState,
  raw: string,
): GuidedIntakeState {
  if (state.phase !== "interview" || !state.departmentId) return state;
  const topic = topicAt(state.topicIndex);
  if (!topic) return state;
  const cleaned = raw.trim();
  if (!cleaned) return state;
  const script = scriptFor(state, topic);

  if (!state.pendingFollowUp && wordCount(cleaned) < 3) {
    return { ...state, pendingFollowUp: true, draftShort: cleaned };
  }

  const text =
    state.pendingFollowUp && state.draftShort
      ? `${state.draftShort}\n${cleaned}`
      : cleaned;
  const answers = [
    ...state.answers,
    { topic, prompt: script.prompt, text },
  ];
  const nextIndex = state.topicIndex + 1;
  const base = {
    ...state,
    answers,
    pendingFollowUp: false,
    draftShort: "",
  };
  if (script.sourcePause) {
    return { ...base, phase: "sources" };
  }
  if (nextIndex >= INTAKE_TOPICS.length) {
    return { ...base, phase: "card", topicIndex: nextIndex };
  }
  return { ...base, phase: "interview", topicIndex: nextIndex };
}

export function confirmSources(
  state: GuidedIntakeState,
  picked: RankedSource[],
): GuidedIntakeState {
  if (state.phase !== "sources") return state;
  const seen = new Set(state.confirmed.map((item) => item.id));
  const confirmed = [...state.confirmed];
  for (const item of picked) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    confirmed.push(item);
  }
  const nextIndex = state.topicIndex + 1;
  if (nextIndex >= INTAKE_TOPICS.length) {
    return {
      ...state,
      confirmed,
      phase: "card",
      topicIndex: nextIndex,
      pendingFollowUp: false,
      draftShort: "",
    };
  }
  return {
    ...state,
    confirmed,
    phase: "interview",
    topicIndex: nextIndex,
    pendingFollowUp: false,
    draftShort: "",
  };
}

export function sourceTopic(state: GuidedIntakeState): IntakeTopic | null {
  if (state.phase !== "sources") return null;
  return state.answers[state.answers.length - 1]?.topic ?? null;
}

export function departmentShort(label: string): string {
  const key = label.trim().toLowerCase();
  if (key.includes("business")) return "BD";
  if (key.includes("financ") || key.includes("account")) return "Finance";
  if (key.includes("product")) return "Product";
  if (key.includes("engineer")) return "Engineering";
  if (key.includes("market")) return "Marketing";
  if (key.includes("legal")) return "Legal";
  if (key.includes("operation")) return "Operations";
  if (key.includes("executive")) return "Executive";
  return label.trim() || "Team";
}

export function sourceFeedTag(
  departmentLabel: string,
  provider: SourceProvider,
): string {
  const place = provider === "github" ? "GitHub" : "Drive";
  return `${departmentShort(departmentLabel)} questions answered from ${place}`;
}

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

function providerBias(
  departmentId: GuidedDepartmentId,
  topic: IntakeTopic,
  provider: SourceProvider,
): number {
  if (
    topic === "systems" &&
    departmentId === "Engineering" &&
    provider === "github"
  ) {
    return 4;
  }
  if (topic === "contacts" && provider === "google_drive") return 3;
  if (
    topic === "systems" &&
    departmentId !== "Engineering" &&
    provider === "google_drive"
  ) {
    return 3;
  }
  if (
    topic === "systems" &&
    departmentId === "Engineering" &&
    provider === "google_drive"
  ) {
    return 1;
  }
  return 0;
}

function keywordList(
  departmentId: GuidedDepartmentId,
  topic: IntakeTopic,
): string[] {
  return [
    ...DEPARTMENT_KEYWORDS[departmentId],
    ...SCRIPTS[departmentId][topic].keywords,
  ];
}

function haystackHits(hay: string[], needle: string): boolean {
  return hay.some(
    (token) =>
      token === needle || token.includes(needle) || needle.includes(token),
  );
}

export function rankLikelySources(input: {
  departmentId: GuidedDepartmentId;
  departmentLabel: string;
  topic: IntakeTopic;
  answer: string;
  redirectQuery?: string;
  candidates: SourceCandidate[];
  limit?: number;
}): RankedSource[] {
  const limit = input.limit ?? 3;
  const redirect = input.redirectQuery?.trim() || "";
  const redirectTokens = tokens(redirect);
  const answerTokens = tokens(input.answer);
  const keywords = keywordList(input.departmentId, input.topic);
  const tiedTo = TOPIC_LABEL[input.topic];

  const ranked = input.candidates.map((candidate) => {
    const hay = tokens(`${candidate.label} ${candidate.detail || ""}`);
    const redirectHit =
      redirectTokens.length === 0 ||
      redirectTokens.some((token) => haystackHits(hay, token));
    if (!redirectHit) {
      return { candidate, score: 0, overlap: 0, keywordHits: 0 };
    }
    let overlap = 0;
    for (const token of answerTokens) {
      if (haystackHits(hay, token)) overlap += 2;
    }
    let keywordHits = 0;
    for (const keyword of keywords) {
      if (haystackHits(hay, keyword)) keywordHits += 1;
    }
    const score =
      providerBias(input.departmentId, input.topic, candidate.provider) +
      overlap +
      keywordHits +
      (redirect ? 8 : 0);
    return { candidate, score, overlap, keywordHits };
  });

  const viable = ranked.filter((item) => item.score > 0);
  const pool = redirect
    ? viable
    : viable.length > 0
      ? viable
      : ranked
          .map((item) => ({
            ...item,
            score: providerBias(
              input.departmentId,
              input.topic,
              item.candidate.provider,
            ),
          }))
          .filter((item) => item.score > 0);

  return pool
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.candidate.label.localeCompare(b.candidate.label);
    })
    .slice(0, limit)
    .map((item) => {
      const place =
        item.candidate.provider === "github" ? "repository" : "Drive file";
      let whyLikely: string;
      if (redirect) {
        whyLikely = `You asked to look for “${redirect}”. This is the closest ${place}.`;
      } else if (item.overlap > 0) {
        whyLikely = `Language from your answer shows up on this ${place}.`;
      } else {
        whyLikely = `Closest ${place} we can see for ${input.departmentLabel}. Redirect us if this is the wrong place.`;
      }
      return {
        ...item.candidate,
        score: item.score,
        whyLikely,
        feedTag: sourceFeedTag(input.departmentLabel, item.candidate.provider),
        tiedTo,
      };
    });
}

export const PREVIEW_SOURCE_CANDIDATES: SourceCandidate[] = [
  {
    id: "gh-payments",
    provider: "github",
    label: "northstar/payments-service",
    target: "northstar/payments-service",
    detail: "Bank payment APIs, ledger webhooks, and the deploy pipeline",
  },
  {
    id: "gh-infra",
    provider: "github",
    label: "northstar/infra",
    target: "northstar/infra",
    detail: "Terraform for production services and on-call runbooks",
  },
  {
    id: "gh-site",
    provider: "github",
    label: "northstar/marketing-site",
    target: "northstar/marketing-site",
    detail: "Public marketing site and campaign landing pages",
  },
  {
    id: "drive-pipeline",
    provider: "google_drive",
    label: "BD partner pipeline",
    target: "https://drive.google.com/file/d/bd-pipeline",
    detail: "Live partner accounts, founder intros, and deal stages",
  },
  {
    id: "drive-pricing",
    provider: "google_drive",
    label: "Pricing guardrails",
    target: "https://drive.google.com/file/d/pricing",
    detail: "Approved commercial terms and discount limits for deals",
  },
  {
    id: "drive-messaging",
    provider: "google_drive",
    label: "Positioning and claims",
    target: "https://drive.google.com/file/d/messaging",
    detail: "Current messaging, approved customer claims, and launch narrative",
  },
  {
    id: "drive-contracts",
    provider: "google_drive",
    label: "MSA and NDA templates",
    target: "https://drive.google.com/file/d/contracts",
    detail: "Standard contracts, redlines, and the DPA",
  },
  {
    id: "drive-budget",
    provider: "google_drive",
    label: "FY budget and approvals",
    target: "https://drive.google.com/file/d/budget",
    detail: "Spend limits, invoice rules, and the monthly close checklist",
  },
  {
    id: "drive-roadmap",
    provider: "google_drive",
    label: "Product roadmap and PRDs",
    target: "https://drive.google.com/file/d/roadmap",
    detail: "Specs, research notes, and what we will not build",
  },
  {
    id: "drive-runbooks",
    provider: "google_drive",
    label: "Ops runbooks",
    target: "https://drive.google.com/file/d/runbooks",
    detail: "Vendor onboarding, access provisioning, and internal process",
  },
  {
    id: "drive-board",
    provider: "google_drive",
    label: "Board goals and metrics",
    target: "https://drive.google.com/file/d/board",
    detail: "Quarterly OKRs, the board deck, and company metrics",
  },
];

export function buildKnowledgeCard(input: {
  departmentLabel: string;
  ownerName: string;
  answers: AnswerRecord[];
  sources: RankedSource[];
}): KnowledgeCardModel {
  const department = input.departmentLabel.trim() || "Team";
  const ownerName = input.ownerName.trim() || "This person";
  const job = input.answers.find((answer) => answer.topic === "job");
  const facts: KnowledgeFact[] = input.answers.map((answer) => {
    const related = input.sources.filter(
      (source) => source.tiedTo === TOPIC_LABEL[answer.topic],
    );
    return {
      id: `fact-${answer.topic}`,
      topic: answer.topic,
      topicLabel: TOPIC_LABEL[answer.topic],
      text: answer.text,
      department,
      sources: [
        { provider: "interview", label: "Said in the intake" },
        ...related.map((source) => ({
          provider: source.provider,
          label: source.feedTag,
          target: source.target,
        })),
      ],
    };
  });

  return {
    title: `${ownerName}'s ${department} knowledge card`,
    department,
    ownerName,
    summary:
      job?.text.replace(/\s+/g, " ").trim() ||
      `${ownerName} captured how ${department} work actually runs.`,
    payoffNote: PAYOFF_LINE,
    facts,
    sources: input.sources,
  };
}

export function toCapabilityPayload(
  card: KnowledgeCardModel,
  visibility: CardVisibility,
): {
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  visibility: CardVisibility;
  concepts: Array<{
    name: string;
    summary: string;
    details: string;
    relatedConceptNames: string[];
  }>;
  rules: Array<{
    title: string;
    instruction: string;
    authoritySource: string;
    conceptNames: string[];
  }>;
  exampleQuestions: Array<{
    question: string;
    whyItMatters: string;
    investigationHint: string;
    conceptNames: string[];
  }>;
  toolConnectors: Array<{
    toolKey: ToolKey;
    name: string;
    requirement: "required" | "optional";
    resources: string[];
    whyNeeded: string;
  }>;
  bookmarks: Array<{
    label: string;
    target: string;
    toolKey: ToolKey;
    note: string;
  }>;
  referenceDocs: Array<{
    title: string;
    content: string;
    docType: "notes";
  }>;
} {
  const conceptNames = card.facts.map((fact) => fact.topicLabel);
  const providers = new Map<SourceProvider, string[]>();
  for (const source of card.sources) {
    const list = providers.get(source.provider) || [];
    list.push(source.target);
    providers.set(source.provider, list);
  }

  const toolConnectors = [...providers.entries()].map(([provider, resources]) => ({
    toolKey: provider as ToolKey,
    name: provider === "github" ? "GitHub" : "Google Drive",
    requirement: "required" as const,
    resources,
    whyNeeded: sourceFeedTag(card.department, provider),
  }));

  return {
    title: card.title,
    department: card.department,
    tagline: `Working context from ${card.ownerName}, tagged by ${card.department} and by the source that feeds each fact.`,
    summary: card.summary,
    outOfScope: `This is ${card.ownerName}'s working knowledge. Ask them directly before treating it as a formal approval.`,
    visibility,
    concepts: card.facts.map((fact) => ({
      name: fact.topicLabel,
      summary: fact.text.replace(/\s+/g, " ").slice(0, 280),
      details: [
        fact.text,
        "",
        `Department: ${fact.department}`,
        `Sources: ${fact.sources
          .map((source) =>
            source.target ? `${source.label} (${source.target})` : source.label,
          )
          .join("; ")}`,
      ].join("\n"),
      relatedConceptNames: [],
    })),
    rules: [
      {
        title: "Read the tagged source before guessing",
        instruction: card.sources.length
          ? `Each fact is tagged with ${card.department} and the place it came from. Open that source before answering. ${card.sources
              .map((source) => `${source.label}: ${source.feedTag}`)
              .join(" ")}`
          : `These facts came from ${card.ownerName}'s intake. No connected file was confirmed.`,
        authoritySource: "Guided intake",
        conceptNames,
      },
    ],
    exampleQuestions: [
      {
        question: `What is ${card.ownerName} in charge of in ${card.department}?`,
        whyItMatters: "Stops the team from reconstructing a role from a title.",
        investigationHint: "Start with the fact tagged In charge of.",
        conceptNames: ["In charge of"],
      },
      {
        question: `Where do ${card.ownerName}'s contacts come from?`,
        whyItMatters: "The origin of the work is usually missing from the job description.",
        investigationHint: "Use the fact tagged Where contacts come from, then its source.",
        conceptNames: ["Where contacts come from"],
      },
      {
        question: `Which systems does ${card.ownerName} own?`,
        whyItMatters: "The next person needs the system, not a memory of it.",
        investigationHint: "Open the source tagged on Systems they own.",
        conceptNames: ["Systems they own"],
      },
    ],
    toolConnectors,
    bookmarks: card.sources.map((source) => ({
      label: source.label,
      target: source.target,
      toolKey: source.provider as ToolKey,
      note: `${source.feedTag}. Tied to ${source.tiedTo}.`,
    })),
    referenceDocs: [
      {
        title: `${card.department} intake`,
        docType: "notes",
        content: card.facts
          .map((fact) => {
            const tags = fact.sources.map((source) => source.label).join(", ");
            return `## ${fact.topicLabel}\nDepartment: ${fact.department}\nSources: ${tags}\n\n${fact.text}`;
          })
          .join("\n\n"),
      },
    ],
  };
}
