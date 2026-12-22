# Agent control plane: purpose, and how specs drive it

## The problem

An agent that builds from free text guesses. "Update the press site" doesn't say which
project, which systems it may touch, what is off limits, or how anyone would know it is
done. The agent fills each gap with a guess, and the result is a misunderstanding.

## The idea

Nothing is built from free text. A human request becomes a **spec**. The spec is
**evaluated** before any agent sees it. The agent's work is then **checked again** against
the same spec. Where the work touches other systems, a typed **registry** says exactly what
the agent may do.

This repo already runs that loop for issue builds (agent first execution):

| Stage | Where it lives | What it does |
| --- | --- | --- |
| 1. Write the spec | `.github/ISSUE_TEMPLATE/spec.yml` | Fixed sections: Goal, In scope, Out of scope, Acceptance criteria, Notes. Every spec has the same shape. |
| 2. Evaluate the spec | `.github/workflows/spec-to-pr.yml`, `.github/scripts/spec-check.mjs` | An LLM judge scores goal, scope, out of scope, acceptance and ambiguity (0 to 2 each). Weak specs get `needs-spec` and feedback. Passing specs get `agent-building`. |
| 3. Build | `build` job in `spec-to-pr.yml` | Claude builds only the "In scope" items, avoids "Out of scope", adds a test per acceptance criterion, and opens a PR that starts with `Closes #N`. |
| 4. Verify | `.github/workflows/ci.yml` | `test:unit`, `typecheck` and `lint` are the hard gate. |
| 5. Judge the result | `.github/workflows/pr-jury.yml` | Three models grade the PR against the spec's acceptance criteria. Advisory. |

The control plane work (roadmap step 1 onward) is built through this same pipeline. It
adds no second process. Its schemas make the *runtime* half of the idea checkable in code.

## What the control plane adds

`src/lib/control-plane` holds platform-neutral types, validated with Zod:

- `Project`, `Scope`, `ResourceSelector` and `Registry` say which project an agent works
  on, which connectors and accounts it may use, and whether access is `read` or `write`.
- `Spec` is the same shape as the issue template (goal, in scope, out of scope,
  acceptance). A spec with empty acceptance criteria is rejected in code, not only by the judge.
- `Action` is a single thing an agent wants to do, so it can be checked against its
  project's scopes.

One definition means the spec the judge scores, the spec the agent builds from, and the
scope the agent is held to cannot drift apart.

## What makes a good spec

The best spec is the one that captures the requirement most accurately. The judge scores
that directly, so write for it:

1. **Goal.** The outcome and why it matters, in one or two sentences. A reader should get
   the purpose without opening any other file.
2. **In scope.** Concrete changes: files, functions, behaviour.
3. **Out of scope.** What the agent must not touch. This is what stops wandering.
4. **Acceptance criteria.** One verifiable line each. If a test or a reviewer can't say
   pass or fail, it isn't a criterion.
5. **Notes.** Links and gotchas. Optional.

Leave out anything the code already answers (field names, file layout, test style). The
agent reads the repo. Spend words on decisions the code can't make for it.

Specs should be easy to read: plain words, short lines, and the "why" stated up front.

## Improving the spec standard

The rubric in `.github/scripts/spec-check.mjs` is the single definition of "a good spec".
To raise accuracy, change the rubric there, and keep the template in
`.github/ISSUE_TEMPLATE/spec.yml` matched to it. Two common blockers seen so far, worth
stating in a spec up front:

- Say whether a rule applies to test files, when the rule is about imports or dependencies.
- Say what happens when checks overlap, such as whether later checks run if an earlier one fails.
