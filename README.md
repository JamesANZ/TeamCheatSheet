# Workbase — AI Capability Cards

**Turn what one teammate knows—and which tools to connect—into private, shareable cards so anyone at work can get reliable answers from Claude Enterprise, ChatGPT, Microsoft Copilot, or built-in Q&A.**

---

## The Spark Behind This Project

Workbase started from a real Slack message from a teammate:

![The Slack question that inspired AI Capability Cards](./docs/assets/inspiration-slack-question.png)

> _"do we use one smart contract or are all the bank smart contracts the same but dioffernt? is this a dumb question? how does it work? also how do we secure this contract? which i assume is upgradable"_

Two things immediately stood out about this message:

1. **It is not a dumb question at all.** Understanding how bank contracts work and how they are secured matters directly to product, legal, compliance, and partnerships.
2. **Our company's existing work AI could have answered it in seconds**—_if_ it knew which code repositories mattered and had a bit of plain-English context from an engineer.

Instead, because she had no way of knowing which GitHub repos to connect or how to frame the context for her AI assistant, she had to track down an engineer on Slack. And the exact same thing happens across **every department**:

- Leadership asks Engineering how systems and permissions work.
- Engineering and Sales ask Legal what terms apply to a new partner agreement.
- Teams ask Accounting what the spend approval rules or close deadlines are.
- New hires ask Marketing where current positioning and brand rules live.

---

## 1. What Problem Are We Solving?

Companies increasingly pay for powerful AI assistants like **Claude Enterprise, ChatGPT, and Microsoft Copilot**. Many of those AI assistants already support connectors to company tools like GitHub, Google Drive, SharePoint, Slack, Notion, and HubSpot.

**Yet having an AI assistant does not mean employees know how to make it useful inside their company:**

- **People do not know which tools to connect.** Someone outside a department does not know which GitHub repositories Engineering uses, which SharePoint folder Legal keeps current templates in, or where Finance tracks policies.
- **Connecting a tool without context gives weak or wrong answers.** Even when Drive or GitHub is connected, the AI does not know which files are outdated, how internal concepts connect to one another, what unwritten company rules apply, or how an expert actually checks an answer.
- **People do not know what questions are even possible to ask.** Without examples from someone who knows the domain, coworkers default back to interrupting colleagues on Slack.

**The real bottleneck is not AI capability—it is capturing, packaging, sharing, and maintaining the know-how and tool setup needed to use AI well.**

---

## 2. How We Solve It

**Workbase** lets employees package their expertise into **AI Capability Cards**.

1. **One expert teaches the AI once:** Any employee—in **Engineering, Legal, Marketing, Business Development, Accounting, Operations, or Leadership**—chats with an AI interviewer in plain English, shares how their area works, and selects **which tool connectors** coworkers should turn on. Behind the scenes, Workbase links those concepts, rules, and tools in a **Neo4j knowledge graph** so the AI always gets sharp, relevant context instead of bloated text dumps.
2. **They privately invite coworkers:** Cards are private by default. Only invited, authenticated colleagues can open them.
3. **Coworkers follow a guided setup for their work AI (or ask right here):** When a colleague accepts an invitation, Workbase walks them step-by-step through turning on the recommended tool connectors inside **Claude Enterprise, ChatGPT, Microsoft Copilot** (or using Workbase's built-in Q&A chat), confirms their access, and lets them ask real questions immediately.

```mermaid
flowchart LR
    subgraph step1 [1. Capture Expertise]
        Creator["Expert (Eng, Legal, Marketing, BD, Finance)"] --> Interview["Chats with AI Interviewer"]
        Creator --> PickTools["Picks Tools Coworkers Should Connect"]
        Interview --> GraphCard["Capability Card Stored in Neo4j"]
        PickTools --> GraphCard
    end

    subgraph step2 [2. Share and Set Up]
        GraphCard --> Invite["Private Invite (Verified via NextAuth)"]
        Invite --> Setup["Step-by-Step Setup Checklist"]
        Setup --> ConnectTools["Turn On Tool Connectors and Confirm Access"]
    end

    subgraph step3 [3. Use Everywhere and Improve]
        ConnectTools --> ExternalAI["Ask in Claude Enterprise, ChatGPT, or Copilot"]
        ConnectTools --> BuiltInChat["Ask in Built-in Q&A Chat"]
        ExternalAI --> Improve["Owner Approves Updates Over Time"]
        BuiltInChat --> Improve
    end
```

---

## 3. Core Features

### 1. Conversational Card Creator (For Every Department)

Anyone can create a useful card without knowing how to write prompts or configure AI systems:

- **Start from a department or custom topic:** _Engineering_, _Legal_, _Marketing_, _Business Development_, _Accounting & Finance_, _Executive_, or _Custom_.
- **Plain-English AI interview:** The AI asks natural questions about your role, responsibilities, frequent coworker questions, authoritative sources, and unwritten context that is not documented anywhere.
- **Optional document & note uploads:** Paste or upload policies, playbooks, or reference docs so a card is immediately useful even without external tool connections.
- **Human review & approval:** Behind the scenes, Workbase organizes what you shared into connected concepts, rules, and example questions—presenting a clean, easy-to-read card preview where you edit and approve exactly what gets included before sharing.

### 2. Tool Connector Recommendations & AI Discovery

Tool connectors are central to making existing work AI assistants genuinely useful:

- **Tell coworkers which tools to connect:** Creators pick the tools recipients should connect to **Claude Enterprise, ChatGPT, Microsoft Copilot**, or Workbase—such as **GitHub, Google Drive, SharePoint, OneDrive, Slack, Microsoft Teams, Notion, Confluence, HubSpot, Salesforce, Jira/Linear, or Finance tools**—and specify:
  - Which exact repositories, folders, workspaces, or channels matter.
  - Whether each connector is **Required** or **Optional**.
- **AI-assisted discovery while creating:** Optionally connect your own tool while creating a card (starting with **GitHub** in V1) so the AI can scan your repos or docs, ask which ones matter (for example, smart contract ownership vs. bank integrations), and suggest recurring coworker questions to include.

### 3. Clear, Jargon-Free Card Page

Anyone viewing a card immediately understands:

- **What the card covers** and **who maintains it**.
- **Whether they are authorized** to use it.
- **Which knowledge sources and tool connectors** it uses (Required vs. Optional).
- **Practical starter questions** they can click and ask right away—for example:
  - _Engineering Card:_ "Does each bank get its own smart contract, and how is upgradeability secured?"
  - _Legal Card:_ "What contractual obligations apply when onboarding a new banking partner?"
  - _Business Development Card:_ "What commercial steps are required before a partner goes live?"
  - _Accounting Card:_ "What approvals are needed for a new vendor contract over $25,000?"
  - _Marketing Card:_ "What are our approved claims when describing reserve backing to partners?"

### 4. Private Sharing & Permission-Safe Access

- **Private by default:** There is no public directory of internal company cards.
- **Verified invitations via NextAuth:** Creators invite specific individuals or teams; recipients must sign in and verify their work identity before accessing a card.
- **Full owner control:** See everyone who has access, push card updates, or revoke access at any time.
- **Never bypasses company permissions:** Receiving a card never grants backdoor access to restricted repositories, folders, or systems. Every coworker connects tools under their own work permissions.

### 5. Step-by-Step Setup for Claude Enterprise, ChatGPT, Copilot & Built-In Chat

Instead of expecting nontechnical coworkers to figure out AI integrations, accepting an invite launches a simple onboarding checklist tailored to their chosen AI tool:

1. **Accept invitation** and confirm work identity.
2. **Connect recommended tools** in Claude Enterprise, ChatGPT, Microsoft Copilot, or Workbase (automatically recognizing already-completed connections where possible, and clearly separating Required vs. Optional steps).
3. **Guided help if access is missing:** If a coworker lacks permission to a repo or folder, Workbase explains what the card can already answer on its own and provides a simple way to request tool access from the right owner.
4. **Activate & ask your first question**—either directly inside Claude Enterprise / ChatGPT / Copilot or immediately in Workbase's built-in Q&A chat.

### 6. Focused Context & Combining Cards Across Departments

Real business questions rarely stay inside one team. Authorized employees can turn on multiple cards at the same time—for example, combining **Engineering + Legal + Business Development** cards to ask:

> _"Why is onboarding this banking partner taking longer than expected?"_

Because Workbase connects related concepts across cards in **Neo4j**, the AI pulls in only the relevant pieces from Legal, Business Development, and Engineering—avoiding bloated context windows while catching cross-team connections that plain keyword search misses.

Card owners can also optionally make just a card's title and maintainer visible internally (without revealing any private card content) so colleagues know they can request access when a question crosses departments.

### 7. Living Cards That Improve Over Time

Cards stay accurate instead of becoming stale documentation:

- **Connected sources stay live:** Updates to underlying documents or code repositories are reflected automatically when queried.
- **Suggested card improvements:** When coworkers repeatedly ask new questions or hit missing context, the AI proposes clear updates to the card owner.
- **Owner approval & version history:** Nothing changes silently—owners review, edit, or approve suggestions with a full history of versions.

---

## 4. Why Neo4j Under the Hood?

Users never have to look at or manage a database graph—everything on screen feels as simple as chatting and sharing a document. Under the hood, **Neo4j** solves three hard problems cleanly:

1. **Keeps the AI context window small and accurate:** Instead of dumping whole cards and uploaded docs into every prompt, Neo4j uses built-in vector search plus concept links to pull **only the exact concepts, rules, and tool pointers** needed for that specific question.
2. **Connects related concepts naturally:** In the screenshot example, `Banking Partner` connects to `Smart Contract Architecture`, which connects to `Upgrade Security`, which points to `GitHub: smart-contracts`. Even if a coworker phrases a question informally, following those links brings back the complete picture—including across multiple department cards.
3. **Enforces permissions in the same step:** Because users, private invitations, cards, concepts, and tool connectors live in the same graph, every lookup strictly follows cards the signed-in user has active access to. Revoking an invite immediately cuts off access everywhere.

```mermaid
flowchart LR
    User["Signed-in Employee (NextAuth)"] -->|"Active Invite"| Card["Engineering or Legal Card"]
    Card -->|"Covers"| ConceptA["Concept: Bank Onboarding"]
    ConceptA -->|"Relates To"| ConceptB["Concept: Contract Upgrade Security"]
    ConceptA -->|"Governed By"| Rule["Rule: Multisig Approval Required"]
    ConceptB -->|"Check Live In"| Tool["Tool Connector: GitHub or SharePoint"]
```

---

## 5. How Everyday Situations Work

- **What if a creator does not connect any external tools?**
  - That is completely fine. A card built purely through the AI conversation (plus any pasted notes or uploaded files) still works end-to-end.
- **What if a coworker (like a CEO, lawyer, or marketer) does not have GitHub or access to a restricted folder?**
  - First, they still get clear, high-level answers right away using the approved knowledge the creator included inside the card itself. Second, if a deeper question needs live repo or folder access, Workbase explains that clearly and helps them request permission—without ever exposing restricted data.
- **How do cards work inside Claude Enterprise, ChatGPT, and Copilot?**
  - Where an AI assistant supports live connections (such as MCP connectors in Claude and ChatGPT), users connect Workbase once so all their active cards (and Neo4j-powered context lookups) stay synced automatically alongside the native tool connectors they turned on. For Projects, Custom GPTs, or Copilot Agents, Workbase generates a guided setup pack plus step-by-step instructions for enabling the recommended tool connectors—and Workbase's built-in Q&A chat always works immediately with zero external setup.

---

## 6. Tech Stack & Architecture

Workbase is built as a full-stack **Node.js** web application:

- **Framework:** **Next.js** (App Router, TypeScript, Node.js runtime) — powers the Card Creator interview UI, Card pages, private invitation flows, Guided Setup Checklists, built-in Q&A chat, and external work AI connection endpoints in a single project.
- **Authentication & OAuth:** **NextAuth (`next-auth` + `@auth/neo4j-adapter`)** — handles verified employee login (Google Workspace, Microsoft Entra ID / Office 365, GitHub, and Email) to keep invitations private, and manages user-scoped OAuth connections (starting with GitHub) so live lookups always respect each employee's real permissions.
- **Graph & Vector Database:** **Neo4j 5+** (`neo4j-driver` + built-in Neo4j Vector Index, runnable locally via Docker Compose or hosted on Neo4j Aura) — stores users, organizations, private invitations, Capability Cards, card versions, linked concepts and rules, tool connector recommendations, and vector embeddings in one unified graph.
- **AI Layer:** **Vercel AI SDK** — powers the adaptive conversational card interview, automatic extraction of concepts and relationships into Neo4j, optional source discovery, and grounded single- and multi-card Q&A with clear source citations.

---

## 7. V1 Focus vs. Next Phases

### V1 (Proving the Core Loop)

- Conversational AI Card Creator with templates across Engineering, Legal, Marketing, Business Development, Accounting, Executive, and Custom domains—automatically organizing expertise into Neo4j concepts and rules behind a simple review UI.
- Optional note/document uploads so cards work without mandatory integrations.
- Tool Connector recommendation catalog for **Claude Enterprise, ChatGPT, and Microsoft Copilot** across workplace tools—plus live **GitHub** OAuth discovery and permission-checked repo Q&A to prove the original smart-contract scenario end to end.
- Private invitations, recipient tracking, and instant access revocation secured by **NextAuth** and Neo4j relationships.
- Guided recipient setup checklist with missing-permission guidance.
- Built-in Neo4j-grounded Q&A chat (single and multi-card) + connection support for existing work AI assistants.
- Card editing and version history.

### Phase 2 (Expanding Discovery & Automation)

- Additional live discovery connectors for Google Drive, SharePoint, Slack, Microsoft Teams, Notion, and HubSpot (automatically spotting recurring questions in Slack/Teams and suggesting relevant folders for Legal, Marketing, BD, and Finance).
- Automated "Suggested Improvements" inbox for card owners based on recurring coworker questions.
- Opt-in internal card title discovery for requesting cross-team invitations safely.

---

## 8. Running Workbase Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure `.env`:**
   Copy `.env.example` to `.env` and fill in your **Neo4j Aura** credentials (`NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, `NEO4J_DATABASE`), `NEXTAUTH_SECRET`, and `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`.
3. **Initialize Neo4j constraints & vector index (optional—also runs automatically on connect):**
   ```bash
   npm run db:init
   ```
4. **Start the Next.js app:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) to sign in as **Jeanne Bardin**, **James Sangalli**, **Alex Rivera (CEO)**, **Sarah Chen (Legal)**, or **Marcus Vance (Finance)**—or sign in with any work email to create, share, and activate Capability Cards.
