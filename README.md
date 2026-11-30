# TeamCheatSheet: AI Capability Cards

Share the tools and context coworkers need to work smoothly with each team and get more out of AI.

## Inspiration

TeamCheatSheet started from a real Slack message from a teammate:

![The Slack question that inspired AI Capability Cards](./docs/assets/inspiration-slack-question.png)

> _"do we use one smart contract or are all the bank smart contracts the same but dioffernt? is this a dumb question? how does it work? also how do we secure this contract? which i assume is upgradable"_

It is a great question, and our company AI could have answered it in seconds if it knew which code repos mattered and had plain-English context from an engineer.

---

## 1. The Problem

Companies give employees **Claude Enterprise, ChatGPT, and Microsoft Copilot**, yet coworkers still spend all day asking basic cross-team questions on Slack:

- **Nobody knows which tools or folders other teams use.** Non-engineers do not know which GitHub repos matter. Engineers do not know which SharePoint folder Legal uses for active contracts or where Finance keeps spend rules.
- **Connecting a tool without context produces weak answers.** AI does not know which files are outdated or what unwritten company rules apply.
- **People do not know what to ask.** Without examples from someone who knows the area, coworkers default back to Slack.

---

## 2. How TeamCheatSheet Solves It

1. **Teach once in plain English:** Anyone in Engineering, Legal, Marketing, Business Development, Finance, or Operations chats with the AI interviewer and selects which workplace tool connectors teammates should turn on.
2. **Share privately by default:** Workplace cards stay private or org-discoverable. Only invited or authorized coworkers open them.
3. **Optionally publish public Skill Cards:** Showcase a personal setup with public GitHub/other links via a shareable URL — viewable without login. Live private-tool access remains invite-gated.
4. **Plug into any work AI:** Recipients follow a short checklist to connect recommended tools in **Claude Enterprise, ChatGPT, Microsoft Copilot**, or TeamCheatSheet's built-in Q&A chat.

```mermaid
flowchart LR
    subgraph step1 [1. Capture]
        Creator["Team Expert"] --> Interview["Plain-English AI Interview"]
        Creator --> PickTools["Select Tool Connectors"]
        Interview --> GraphCard["Capability Card in Neo4j"]
        PickTools --> GraphCard
    end

    subgraph step2 [2. Share]
        GraphCard --> Invite["Private Invite (NextAuth)"]
        Invite --> Setup["Guided Setup Checklist"]
        Setup --> ConnectTools["Connect Tools & Check Access"]
    end

    subgraph step3 [3. Use & Improve]
        ConnectTools --> ExternalAI["Claude, ChatGPT, or Copilot"]
        ConnectTools --> BuiltInChat["Built-in Q&A Chat"]
        ExternalAI --> Improve["Owner Approves Updates"]
        BuiltInChat --> Improve
    end
```

---

## 3. Core Features

1. **Conversational Card Creator:** Pick a department template (Engineering, Legal, Marketing, BD, Finance, Executive, Operations, or Custom), chat in plain English, upload optional notes, and review the generated card before publishing.
2. **Tool Connector Guide & Discovery:** Recommend Required or Optional connectors (GitHub, Google Drive, SharePoint, Slack, Teams, Notion, Confluence, HubSpot, Salesforce, Linear/Jira, NetSuite/Ramp) and run live GitHub repo discovery while creating a card.
3. **Readable Card Pages:** Every card clearly lists what it covers, who maintains it, required vs. optional tools, and clickable example questions.
4. **Private Sharing & Safe Permissions:** Verified sign-in via NextAuth, instant access revocation, and zero permission bypass. Every user queries live tools with their own credentials. Public Skill Cards are an explicit opt-in for link-based viewing of public metadata only.
5. **Public Skill Cards:** Creators can publish a card as public, copy a share link, and list public repos/bookmarks for anyone to browse.
6. **Guided Setup Checklist:** Tailored steps for Claude Enterprise, ChatGPT, Microsoft Copilot, or built-in chat, including a one-click access request when a recipient lacks repo or folder permissions.
7. **Cross-Team Card Combining:** Turn on multiple cards together (for example Engineering + Legal + BD). Neo4j retrieves only the connected concepts and rules needed for each question, keeping context windows small and accurate.
8. **Maintainer Review Inbox & Version History:** Recurring uncovered questions become suggested improvements that owners can approve or dismiss, tracked with full version history.

---

## 4. Common Edge Cases

- **What if a creator connects zero external tools?** Cards built purely from the AI interview and pasted notes still work end to end.
- **What if a recipient lacks GitHub or folder access?** They still get answers from the approved knowledge inside the card, plus a direct button to request tool access from the owner.
- **What if someone publishes a public card that lists private repos?** Viewers see names/links as metadata only — they do not get live private-repo access. Prefer public repos or URLs for showcase cards.
- **How does external AI sync work?** Claude and ChatGPT connect via a user-scoped MCP URL (`/api/mcp?token=...`), while Projects, Custom GPTs, and Copilot Agents can also use the generated setup pack. Anonymous public viewers get view-only pages (Ask/MCP stay signed-in).

---

## 5. Tech Stack

- **App & API:** Node.js + Next.js (App Router, TypeScript, Tailwind CSS)
- **Authentication:** NextAuth (`next-auth`) with work identity + GitHub, Google, and Microsoft Entra OAuth
- **Knowledge & Permission Graph:** Neo4j Aura (`neo4j-driver` + 1536-dim Neo4j Vector Index)
- **AI Layer:** Vercel AI SDK (`ai`)

```mermaid
flowchart LR
    User["Signed-in Employee"] -->|"Active Invite"| Card["Capability Card"]
    Card -->|"Covers"| ConceptA["Concept: Bank Onboarding"]
    ConceptA -->|"Relates To"| ConceptB["Concept: Upgrade Security"]
    ConceptA -->|"Governed By"| Rule["Rule: Multisig + 48h Timelock"]
    ConceptB -->|"Check Live In"| Tool["Connector: GitHub / SharePoint"]
```

---

## 6. V1 vs. Phase 2

- **V1 (Included):** Conversational card studio across all departments, reference doc uploads, 12-tool connector catalog, live GitHub repo discovery and permission checks, private NextAuth invitations, guided setup checklist, multi-card Neo4j Q&A, live MCP endpoint, inline editing, suggestion inbox, and version history.
- **Phase 2:** Live OAuth discovery for Google Drive, SharePoint, Slack, Notion, and HubSpot, plus automated Slack thread mining for recurring questions.

---

## 7. Quick Start

```bash
npm install
cp .env.example .env   # Add Neo4j Aura, NEXTAUTH_SECRET, and AI keys
npm run db:init        # Optional: initializes Neo4j constraints & vector index
npm run dev            # Runs at http://localhost:3000
```
