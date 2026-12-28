# TeamCheatSheet: AI Capability Cards

Share the tools and context coworkers need to work smoothly with each team and get more out of AI.

## Inspiration

TeamCheatSheet started from a real Slack message from a teammate:

![The Slack question that inspired AI Capability Cards](./docs/assets/inspiration-slack-question.png)

> _"do we use one smart contract or are all the bank smart contracts the same but dioffernt? is this a dumb question? how does it work? also how do we secure this contract? which i assume is upgradable"_

It is a great question, and our company AI could have answered it in seconds if it knew which code repos mattered and had plain-English context from an engineer.

---

## 1. The Problem

Companies give employees **Claude, ChatGPT, and Cursor**, yet coworkers still spend all day asking basic cross-team questions on Slack:

- **Nobody knows which tools or folders other teams use.** Non-engineers do not know which GitHub repos matter. Engineers do not know which Drive folder Legal uses for active contracts or where Finance keeps spend rules.
- **Connecting a tool without context produces weak answers.** AI does not know which files are outdated or what unwritten company rules apply.
- **People do not know what to ask.** Without examples from someone who knows the area, coworkers default back to Slack.

---

## 2. How TeamCheatSheet Solves It

1. **Teach once in plain English:** Anyone chats with the interviewer, attaches the files and repos that matter, and publishes a Skill Card.
2. **Share privately by default:** Workplace cards stay private or visible inside the organisation. Only invited or authorized coworkers open a private card. A creator can also publish a public card.
3. **Use it where work already happens:** Teammates accept an invite in one step. They ask in TeamCheatSheet, or connect the same card in ChatGPT, Claude, or Cursor. Public cards can be asked from a share link, using the notes on the card.

```mermaid
flowchart LR
    subgraph step1 [1. Capture]
        Creator["Team Expert"] --> Interview["Plain-English AI Interview"]
        Creator --> Connect["Connect GitHub, Drive, Slack, or Notion"]
        Interview --> Card["Skill Card"]
        Connect --> Card
    end

    subgraph step2 [2. Share]
        Card --> Private["Private or organisation"]
        Card --> Public["Public link"]
        Private --> Invite["One-click invite"]
    end

    subgraph step3 [3. Use]
        Invite --> Ask["Built-in Q&A"]
        Invite --> Mcp["ChatGPT, Claude, or Cursor"]
        Public --> PublicAsk["Public Ask"]
        Ask --> Review["Owner reviews suggested updates"]
        Mcp --> Review
    end
```

---

## 3. Core Features

1. **Card studio:** Pick a department (Engineering, Legal, Marketing, Business Development, Finance, Product, Executive, Operations, or a custom role), talk or type in plain English, upload notes, and review the card before it is shared.
2. **Live connections:** The creator connects GitHub, Google Drive, Slack, Notion, Claude, or ChatGPT. Recipients use what the creator attached. GitHub and Google Drive can be watched, and a daily check plus webhooks turn source changes into suggested card updates.
3. **Readable card pages:** Every card lists what it covers, who maintains it, which tools it uses, example questions, skills, and prompts. Owners can change a card’s layout, colours, and section order. Organisation admins can brand every card with a logo, palette, and default layout.
4. **Sharing:** Sign in with NextAuth (work email, GitHub, Google, or Microsoft). Cards are private, requestable inside the organisation, or public. Owners can invite teammates, revoke access, and group cards by organisation and team.
5. **Asking:** Turn on one card or several at once. Built-in chat answers from the card and from the creator's connected sources. ChatGPT, Claude, and Cursor connect through the card's MCP link. A markdown pack is there when a client cannot take MCP.
6. **Public Skill Cards:** A public card has a share link and a public Ask page. Visitors see the card and can ask from its notes. They do not get the creator's private GitHub, Drive, Slack, or Notion access.
7. **Owner review and history:** Suggested updates wait for the owner. Each save is kept, and the owner can restore an earlier version.

---

## 4. Common Edge Cases

- **What if a creator connects no external tools?** A card built from the interview and uploaded notes still publishes and answers questions.
- **What if a teammate has no GitHub or Drive account of their own?** They still use the card. Live reads run with the creator's connection, limited to the repos and files the creator attached.
- **What if a public card names a private repo?** Visitors see the name as part of the card. Opening the repo still depends on that person's own access. Public Ask does not call the creator's private connections.
- **What if a watched file changes?** GitHub and Drive updates become suggestions. Nothing on the card changes until the owner saves one.

---

## 5. Tech Stack

- **App & API:** Node.js + Next.js (App Router, TypeScript, Tailwind CSS)
- **Authentication:** NextAuth (`next-auth`) with email plus GitHub, Google, and Microsoft sign-in
- **Knowledge graph:** Neo4j Aura (`neo4j-driver` and a vector index)
- **AI:** Vercel AI SDK (`ai`)
- **Card access for other AI apps:** MCP endpoint, with OAuth for clients that need it

---

## 6. Quick Start

```bash
npm install
cp .env.example .env   # Add Neo4j Aura, NEXTAUTH_SECRET, and AI keys
npm run db:init        # Optional: initializes Neo4j constraints and the vector index
npm run dev            # Runs at http://localhost:3000
```

---

## Agent-first execution

Changes to this repo start as a written spec and end as a reviewed pull request:

1. **Write the spec.** A Skill Card creator opens an issue with the spec template: the goal, what is in and out of scope, and `- [ ]` acceptance criteria.
2. **Spec check.** A judge model scores the issue against a rubric and this repo's Skill Card context in `.github/skill-card-context.md` (purpose, where to look, what to ignore, CI steps). A vague spec, or one that revives ignored work, gets feedback and no code is written.
3. **Claude builds.** When the spec passes, Claude implements it on a new branch and opens a pull request that starts with `Closes #N`.
4. **CI.** Tests, type checks, and lint must pass. CI is the hard gate.
5. **Jury review.** Three models grade the pull request against the spec's acceptance criteria and post one comment. The jury is advisory; a person still decides whether to merge.
