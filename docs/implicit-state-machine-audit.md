# Implicit state machines and duplicate state

Audit of where status lives in this app, which copies can disagree, and which field should be the only source of truth.

There is no billing or entitlement system in the repo. The only scheduled job is the Neo4j keepalive cron, and it does not store a status of its own.

Screens that already use one reducer in `src/lib/state/machines.ts` (sign-in, profile save, card page, org page, onboarding, studio publish, voice capture, and the domain transitions for invitations, join requests, and suggestions) are listed first so they are not treated as still-open bugs. The duplicates below are the ones that can still drift.

## Already one status

These flows no longer keep parallel booleans for the same phase.

| Machine                                    | States                                                                                       | Transitions                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Sign-in / sign-up submit                   | idle, submitting, error                                                                      | submit, fail, succeed. A second submit while submitting is ignored.                                                           |
| Profile settings                           | loading, idle, saving, saved, error                                                          | loaded, save, succeed, fail, dismiss. Saved and error cannot show together. A stale dismiss does not clear an in-flight save. |
| Home and Ask catalogs                      | loading, missing, ready                                                                      | load, ready, missing.                                                                                                         |
| Skill Card page                            | loading, denied (access request idle or sent), ready (invite idle or sending)                | load, ready, deny, request-sent, invite-start, invite-end.                                                                    |
| Org invite and card invite pages           | loading, unavailable, ready with accept idle / accepting / error                             | load, ready, unavailable, accept, accept-failed. A failed accept stays on the loaded invite.                                  |
| Onboarding                                 | loading, then idle or busy with saving / generating / publishing                             | loaded, start, fail, done, reject. Only one task runs.                                                                        |
| New-card studio work                       | idle or busy with discovering / extracting / publishing                                      | start, fail, done, reject.                                                                                                    |
| Question and doc import                    | idle or busy with connecting / analyzing                                                     | same exclusive-work rules.                                                                                                    |
| Organisation screen                        | loading, idle, busy with joining / creating-org / creating-team / inviting / saving-settings | reload, loaded, start, fail, settle. Refresh replaces in-flight work.                                                         |
| GitHub auto-retrieve and connection drawer | idle (one error, one notice) or busy with one named task                                     | begin, succeed, fail, clear. Begin replaces the previous task.                                                                |
| Microphone                                 | idle, listening, transcribing, plus an optional hint                                         | listen, stop, block, transcribe-start, transcribe-end. Listening and transcription do not overlap.                            |
| Card and org invitations                   | pending, accepted, revoked                                                                   | accept (refused after revoke), revoke, reopen (back to pending).                                                              |
| Org join requests                          | pending, approved, declined                                                                  | approve or decline, only from pending.                                                                                        |
| Card suggestions                           | pending, approved, dismissed                                                                 | approve or dismiss, only from pending.                                                                                        |

`setupResourceReducer` (saving vs checking GitHub on an invite checklist) is defined and tested, but no screen uses it. The invite page no longer has that checklist.

## Duplicates that can drift

These nine are now one phase each. The transitions live in `src/lib/state/machines.ts` and the writers in `src/lib/neo4j/graph-repository.ts`. The notes below are the drift that the change removes.

### 1. Invitation status versus timestamps

**Where:** `CardInvitation` and `OrgInvitation` in `src/lib/types.ts`. Writes in `src/lib/neo4j/graph-repository.ts` (`acceptOrgInvitation`, `revokeOrgInvitation`, `createCardInvitation`, `updateInvitationProgress`, `revokeCardInvitation`).

**States:** pending, accepted, revoked.

**Transitions:** accept, revoke, and (card invites only) reopen when the owner invites the same email again.

**What drifts:** `status` is the phase, but `acceptedAt` and `revokedAt` are written beside it and are not always cleared.

- Accept sets `status` to accepted and sets `acceptedAt`. Revoke sets `status` to revoked and sets `revokedAt`, and leaves `acceptedAt` in place. A revoked invite that was previously accepted has both timestamps.
- Reopening a card invite sets `status` back to pending and clears `revokedAt`, and leaves `acceptedAt`. The invite looks pending by status and already accepted by timestamp.
- Org invites have no reopen path, so a revoked org invite keeps `acceptedAt` forever if it was accepted first.
- Card revoke also runs a second Neo4j `SET i.status = 'revoked'` after the in-memory write. Those two writes match today. A later change to only one of them would leave the graph node and the JSON record on different phases.

**Canonical state:** `status` only. Treat `acceptedAt` and `revokedAt` as a log of when the current phase was entered, and clear the timestamp that no longer matches (`acceptedAt` on revoke and on reopen, `revokedAt` on accept and on reopen). Readers should branch on `status`, not on whether a timestamp is present.

### 2. GitHub connection copied onto the user row and into the session

**Where:** `WorkUser.connections.github` and the deprecated top-level `githubToken`, `githubUsername`, and `githubOrgs` in `src/lib/types.ts`. Written together in `upsertUserFromAuth` and `updateUserConnection` in `src/lib/neo4j/graph-repository.ts`, then copied again into the NextAuth JWT in `src/lib/auth/options.ts`.

**States:** disconnected, or connected (token present). Account label and org list are attributes of connected, not a second phase.

**Transitions:** connect or refresh a token, update username or org list, disconnect.

**What drifts:**

- `getGithubAccessToken` prefers `connections.github.accessToken` and falls back to `githubToken`. If a write updates only the legacy field, or only the nested field, `isGithubConnected` and the public connection card disagree with the field a caller read directly.
- Disconnect paths clear both copies. Username updates clear the top-level label only when the token input is empty and username is omitted. A username-only update writes `githubUsername` and, when the nested object exists, `connections.github.username`. If the nested object is missing and only the legacy token remains, the label and the token describe different accounts.
- The JWT stores another copy of `githubToken` and `onboardingCompleted`. Until the session callback reloads the user, the browser session can still say GitHub is connected after the database row was disconnected, or the reverse.

**Canonical state:** `connections.github` only. `getGithubAccessToken` should be the only reader. Drop the top-level mirror once every row has been copied across, and stop putting the raw token on the JWT.

### 3. Connector setup stored as two lists

**Where:** `CardInvitation.completedConnectorIds` and `missingAccessConnectorIds`. Updated independently in `updateInvitationProgress`. Read in `buildGraphContextPacket`, which can mark the same connector completed and missing.

**States per connector:** not started, completed, missing access.

**Transitions:** mark completed, mark missing access, clear.

**What drifts:** The two arrays are written from separate request fields. Nothing removes an id from one list when it is added to the other, so one connector can be in both. Context assembly then reports both `userHasCompletedSetup` and `userMarkedMissingAccess` for that connector. The invite API still accepts both arrays even though the invite page no longer edits them, so an old client can still write the overlap.

**Canonical state:** one map from connector id to `not_started | completed | missing_access`. A connector is in exactly one of those.

### 4. Card publish status versus visibility

**Where:** `CapabilityCard.status` (`draft | published`) and `CapabilityCard.visibility` (`private | org_stub_requestable | public`). `createCapabilityCard` always sets `status: "published"`. Public reads require both `visibility === "public"` and `status === "published"`.

**States that actually occur:** published plus one visibility. `draft` is in the type and is never written.

**Transitions:** create (always published), change visibility on the card page.

**What drifts:** Two fields answer “can a stranger open this card?”. A future writer that sets `draft` without changing visibility, or sets `public` while leaving a stored `draft`, hides or shows the card depending on which check a route copied. `version` also climbs on every save and is not a publish phase.

**Canonical state:** `visibility` for who can see the card. Remove `status` until a real draft step exists. If drafts return, one field should be `draft | published`, and visibility should apply only after publish.

### 5. Access requests that never leave open

**Where:** `AccessRequestItem.status` is `open | resolved`. `createAccessRequest` always stores `open`. No function sets `resolved`. The card page’s “request sent” flag is a separate UI phase on the denied view (`accessRequest: idle | sent`) and is not the stored row.

**States:** open, and a resolved value nothing writes. The button the visitor sees is idle or sent, and that resets on reload.

**Transitions:** create (open). The UI event `request-sent` only changes the page.

**What drifts:** After a refresh, the page can offer another request while an open row already exists. Nothing stops a second open row for the same person and card. `resolved` cannot be reached, so the owner’s list never clears.

**Canonical state:** the stored row, `open | resolved`, with one open row per requester and card. The page should read that row instead of a local sent flag.

### 6. Onboarding finished flag versus the step the person is on

**Where:** `WorkUser.onboardingCompleted` is a single boolean. The onboarding page keeps the real step in component state (org, role, tools, notes) plus `onboardingWorkReducer` for the in-flight save, generate, or publish. The home page treats “not completed” and “no active org” as two separate reasons to show setup.

**States:** in progress, completed. The screen also has many steps that are not stored.

**Transitions:** any successful profile save can set the boolean. `upsertUserFromAuth` only turns it on (`existing || incoming`), so it never returns to false. Leaving onboarding early still leaves `activeOrgId` unset.

**What drifts:** Someone can have `onboardingCompleted: true` and no `activeOrgId`, or an org and `onboardingCompleted: false`. Home has to check both. A session JWT can also hold an older copy of the boolean.

**Canonical state:** derive “setup done” from the profile fields that matter (name, role, and `activeOrgId`), or store one step enum (`account | organisation | tools | done`). Do not keep a boolean that can disagree with those fields.

### 7. Organisation invite code and the enabled switch

**Where:** `Organization.inviteCode` and `inviteCodeEnabled`. Join looks up a code only when `inviteCodeEnabled !== false`.

**States:** no code, code on, code off.

**Transitions:** create org (code on), owner toggles the switch, owner regenerates the code.

**What drifts:** The code string remains when the switch is off. A check that compares the code and forgets the switch accepts a disabled code. A missing `inviteCodeEnabled` is treated as on (`!== false`), so an old row with a code and no flag is open even if the owner never chose that.

**Canonical state:** one value, `disabled | code`. Absence of a code means disabled. Do not store a code that is secretly off, and do not treat a missing flag as enabled.

### 8. New-card page runs several phases at once

**Where:** `src/app/cards/new/page.tsx`. Studio work (discover, extract, publish) is one reducer. Beside it: `resourcesLoading`, `scanningSources`, `sourceError`, and the interview `chatStatus` from the AI SDK (`ready`, `submitted`, `streaming`, and error states).

**States:** idle, loading a connector’s file list, scanning chosen sources, chatting, extracting a draft, publishing.

**Transitions:** each flag is set true and false in its own handler. Studio `start` does not look at `scanningSources` or chat status.

**What drifts:** Scan, chat, extract, and publish can overlap. `sourceError` can stay on screen after a later scan succeeds if that path forgets to clear it, and it is independent of the studio error. The user can start extract while a scan is still running, so the draft is built from a source list that is still changing.

**Canonical state:** one page phase: idle, listing resources, scanning, chatting, extracting, publishing, or error. Starting one phase should be refused while another is busy.

### 9. Smaller UI pairs

These are local and do not touch the database, but each is two flags for one action.

| Place                        | Flags today                                                              | What drifts                                                                                                                                                                                                                                    | Canonical state                                                            |
| ---------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `InterviewRepoPicker`        | `loading` plus `catalog` (null until the first response)                 | Loading can finish with a null catalog, or a catalog can sit under `loading: true` if a second fetch starts. A failed fetch stores a fake “not connected” catalog, so a network error looks like GitHub was never connected.                   | loading, ready, failed.                                                    |
| `CardContributorPanel`       | `busy` and `error`                                                       | Submit sets busy, then sets error, then always clears busy. A double click before the first await can send two posts. `accepted` is a checkbox, not a phase.                                                                                   | idle, submitting, error. Ignore submit while submitting.                   |
| Card page visibility control | `visibilitySaving` beside the card reducer                               | The card can reload into `loading` while the visibility save flag is still true, or the flag can clear while the card on screen is still the old visibility.                                                                                   | a `visibility` task on the card view reducer, same idea as invite sending. |
| `GithubAutoRetriever`        | `ghConnected` boolean plus the retrieve reducer (connecting, retrieving) | The boolean is set from a status fetch. Retrieve can be “connecting” while `ghConnected` is already true, or the boolean can flip true before the retrieve task finishes. The screen then shows both the connected tools and the connect form. | connected is an outcome of the retrieve machine, not a second flag.        |

## Background job

`GET /api/cron/neo4j-keepalive` (daily, `vercel.json`) checks that Aura answers. It does not read or write app status. If Aura is paused, the route returns offline and tells you to resume it in the Neo4j console. There is no stored “paused / waking / online” row to keep in sync. The database’s paused state lives only at Neo4j.

## Billing

No subscription, plan, seat count, or entitlement flags exist in the app types, API routes, or cron jobs. Nothing in this area can drift because it is not modeled.
