# Skill Card context

The spec check reads this file and adds it to the judge prompt.

## Purpose

TeamCheatSheet shares the tools and plain-English context coworkers need to work with each team and get more out of AI.

## Where to look

- `README.md`
- `AGENTS.md`
- `.github/ISSUE_TEMPLATE/spec.yml`
- `.github/workflows/spec-to-pr.yml`
- `.github/scripts/spec-check.mjs`
- `.github/workflows/ci.yml`
- `.github/workflows/pr-jury.yml`
- `.github/scripts/pr-jury.mjs`
- `src/lib/types.ts`

## What to ignore

- closed pull request #15
- branch `cursor/skill-card-workflow-export-f16e`
- issue #13
- pull request #12

## CI steps

- `npm ci`
- `npm run test:unit`
- `npm run typecheck`
- `npm run lint`
