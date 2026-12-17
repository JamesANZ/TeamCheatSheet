# Where status lives

Each flow has one phase. Screen transitions are in `src/lib/state/machines.ts`. Stored transitions are applied in `src/lib/neo4j/graph-repository.ts`.

There is no billing or entitlement model. Scheduled jobs do not keep a status of their own.

## Screens

| Flow                                  | States                                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Sign-in / sign-up                     | idle, submitting, error. A second submit while submitting is ignored.                                     |
| Profile settings                      | loading, idle, saving, saved, error. Saved and error do not show together.                                |
| Home and Ask catalogs                 | loading, missing, ready.                                                                                  |
| Skill Card page                       | loading, denied (access request idle or sent), ready (invite idle or sending, visibility idle or saving). |
| Org invite and card invite pages      | loading, unavailable, ready with accept idle / accepting / error.                                         |
| Onboarding                            | loading, then idle or busy with saving / generating / publishing.                                         |
| New-card studio                       | idle, or busy with one task: listing, scanning, chatting, discovering, extracting, or publishing.         |
| Organisation screen                   | loading, idle, or busy with joining / creating-org / creating-team / inviting / saving-settings.          |
| GitHub retrieve and connection drawer | idle, or busy with one named task.                                                                        |
| Microphone                            | idle, listening, transcribing.                                                                            |

`setupResourceReducer` is defined for an invite checklist the invite page no longer has. Invites are accepted in one step.

## Stored records

- **Cards.** `visibility` is `private`, `org_stub_requestable`, or `public`. There is no draft/published field. `version` counts saves.
- **Card and organisation invitations.** `status` is `pending`, `accepted`, or `revoked`. `acceptedAt` and `revokedAt` are set for the current phase and cleared when that phase ends.
- **Connector setup on an invitation.** `connectorSetup` is the phase map (`completed` or `missing_access`). `completedConnectorIds` and `missingAccessConnectorIds` are written from that map. An id named in both lists is treated as missing access.
- **Access requests.** `open` or `resolved`. Resolve only works from open.
- **Card suggestions.** `pending`, `approved`, or `dismissed`. Approve and dismiss only work from pending.
- **Organisation join requests.** `pending`, `approved`, or `declined`.
- **Onboarding.** `onboardingStep` is `account`, `organisation`, or `done`. `done` requires a name, a role, and an organisation. `onboardingCompleted` is derived from that step for older readers.
- **Organisation share code.** A code string means the code is on. `nextInviteCode` drops the string when the owner turns sharing off. `readableInviteCode` also treats an old row with `inviteCodeEnabled: false` as off.
- **GitHub.** `connections.github` is the connection. A read still accepts a legacy top-level token and then drops those mirror fields.

## Background jobs

- `GET /api/cron/neo4j-keepalive` checks that Aura answers. It does not store a status. If Aura is paused, resume it in the Neo4j console.
- `GET /api/cron/living-cards` checks watched GitHub repos and Google Drive files and writes suggested card updates. The suggestion row is the record. The cron does not store a running/paused flag.
