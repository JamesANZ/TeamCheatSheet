/**
 * @title Explicit state machines
 * @notice Single-status phases for UI flows and domain records.
 * Each reducer replaces a cluster of booleans that could be true together.
 */

export type SubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "error"; message: string };

export type SubmitEvent =
  { type: "submit" } | { type: "fail"; message: string } | { type: "succeed" };

/**
 * @notice Sign-in and sign-up submission. A second submit while one is in flight is ignored.
 */
export function submitReducer(
  state: SubmitState,
  event: SubmitEvent,
): SubmitState {
  switch (event.type) {
    case "submit":
      if (state.status === "submitting") return state;
      return { status: "submitting" };
    case "fail":
      return { status: "error", message: event.message };
    case "succeed":
      return { status: "idle" };
    default:
      return state;
  }
}

export type ProfilePhase =
  | { status: "loading" }
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved" }
  | { status: "error"; message: string };

export type ProfilePhaseEvent =
  | { type: "loaded" }
  | { type: "save" }
  | { type: "succeed" }
  | { type: "fail"; message: string }
  | { type: "dismiss" };

/**
 * @notice Profile settings: load, then idle / saving / saved / error.
 * The saved banner and the error banner cannot show together.
 * A stale dismiss timer does not clear an in-flight save.
 */
export function profilePhaseReducer(
  state: ProfilePhase,
  event: ProfilePhaseEvent,
): ProfilePhase {
  switch (event.type) {
    case "loaded":
      if (state.status !== "loading") return state;
      return { status: "idle" };
    case "save":
      if (state.status === "loading" || state.status === "saving") {
        return state;
      }
      return { status: "saving" };
    case "succeed":
      if (state.status !== "saving") return state;
      return { status: "saved" };
    case "fail":
      if (state.status === "loading") return state;
      return { status: "error", message: event.message };
    case "dismiss":
      if (state.status !== "saved") return state;
      return { status: "idle" };
    default:
      return state;
  }
}

export type RemoteData<T> =
  { status: "loading" } | { status: "missing" } | { status: "ready"; data: T };

export type RemoteEvent<T> =
  { type: "load" } | { type: "ready"; data: T } | { type: "missing" };

/**
 * @notice A fetched resource is loading, missing, or ready. It is never ready and missing.
 */
export function remoteDataReducer<T>(
  state: RemoteData<T>,
  event: RemoteEvent<T>,
): RemoteData<T> {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "ready":
      return { status: "ready", data: event.data };
    case "missing":
      return { status: "missing" };
    default:
      return state;
  }
}

export type GuardedResource<T, Stub> =
  | { status: "loading" }
  | {
      status: "denied";
      message: string;
      stub: Stub | null;
      accessRequest: "idle" | "sent";
    }
  | {
      status: "ready";
      data: T;
      invite: "idle" | "sending";
      visibility: "idle" | "saving";
    };

export type GuardedResourceEvent<T, Stub> =
  | { type: "load" }
  | { type: "ready"; data: T }
  | {
      type: "deny";
      message: string;
      stub: Stub | null;
      accessRequest?: "idle" | "sent";
    }
  | { type: "request-sent" }
  | { type: "invite-start" }
  | { type: "invite-end" }
  | { type: "visibility-start" }
  | { type: "visibility-end" };

/**
 * @notice Card page. Denial (with its access request) and the ready card
 * (with invite sending and visibility saving) are different phases.
 * Visibility saving cannot stay true after the card leaves the ready phase.
 */
export function guardedResourceReducer<T, Stub>(
  state: GuardedResource<T, Stub>,
  event: GuardedResourceEvent<T, Stub>,
): GuardedResource<T, Stub> {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "ready":
      return {
        status: "ready",
        data: event.data,
        invite: "idle",
        visibility: "idle",
      };
    case "deny":
      return {
        status: "denied",
        message: event.message,
        stub: event.stub,
        accessRequest: event.accessRequest ?? "idle",
      };
    case "request-sent":
      if (state.status !== "denied") return state;
      return { ...state, accessRequest: "sent" };
    case "invite-start":
      if (state.status !== "ready" || state.invite === "sending") return state;
      return { ...state, invite: "sending" };
    case "invite-end":
      if (state.status !== "ready" || state.invite !== "sending") return state;
      return { ...state, invite: "idle" };
    case "visibility-start":
      if (state.status !== "ready" || state.visibility === "saving") {
        return state;
      }
      return { ...state, visibility: "saving" };
    case "visibility-end":
      if (state.status !== "ready" || state.visibility !== "saving") {
        return state;
      }
      return { ...state, visibility: "idle" };
    default:
      return state;
  }
}

export type AcceptableResource<T> =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; data: T; accept: "idle" }
  | { status: "ready"; data: T; accept: "accepting" }
  | { status: "ready"; data: T; accept: "error"; message: string };

export type AcceptableResourceEvent<T> =
  | { type: "load" }
  | { type: "ready"; data: T }
  | { type: "unavailable"; message: string }
  | { type: "accept" }
  | { type: "accept-failed"; message: string };

/**
 * @notice Organisation invite. A failed accept stays on the loaded invite instead of replacing it with the load-error screen.
 */
export function acceptableResourceReducer<T>(
  state: AcceptableResource<T>,
  event: AcceptableResourceEvent<T>,
): AcceptableResource<T> {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "ready":
      return { status: "ready", data: event.data, accept: "idle" };
    case "unavailable":
      return { status: "unavailable", message: event.message };
    case "accept":
      if (state.status !== "ready" || state.accept === "accepting")
        return state;
      return { status: "ready", data: state.data, accept: "accepting" };
    case "accept-failed":
      if (state.status !== "ready") return state;
      return {
        status: "ready",
        data: state.data,
        accept: "error",
        message: event.message,
      };
    default:
      return state;
  }
}

export type SetupTask = "saving" | "checking-github";

export type SetupResource<T> =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; data: T; task: "idle" | SetupTask };

export type SetupResourceEvent<T> =
  | { type: "load" }
  | { type: "ready"; data: T }
  | { type: "unavailable"; message: string }
  | { type: "start-task"; task: SetupTask }
  | { type: "end-task" };

/**
 * @notice Invite setup checklist. Saving progress and the GitHub access check share one task slot.
 */
export function setupResourceReducer<T>(
  state: SetupResource<T>,
  event: SetupResourceEvent<T>,
): SetupResource<T> {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "ready":
      return { status: "ready", data: event.data, task: "idle" };
    case "unavailable":
      return { status: "unavailable", message: event.message };
    case "start-task":
      if (state.status !== "ready" || state.task !== "idle") return state;
      return { ...state, task: event.task };
    case "end-task":
      if (state.status !== "ready" || state.task === "idle") return state;
      return { ...state, task: "idle" };
    default:
      return state;
  }
}

export type ExclusiveWork<Task extends string> =
  { status: "idle"; error: string | null } | { status: "busy"; task: Task };

export type ExclusiveWorkEvent<Task extends string> =
  | { type: "start"; task: Task }
  | { type: "fail"; message: string }
  | { type: "done" }
  | { type: "reject"; message: string }
  | { type: "clear" };

/**
 * @notice One in-flight task. `done` after `fail` keeps the error.
 * `reject` records a validation error only while idle.
 */
export function exclusiveWorkReducer<Task extends string>(
  state: ExclusiveWork<Task>,
  event: ExclusiveWorkEvent<Task>,
): ExclusiveWork<Task> {
  switch (event.type) {
    case "start":
      if (state.status === "busy") return state;
      return { status: "busy", task: event.task };
    case "fail":
      return { status: "idle", error: event.message };
    case "done":
      if (state.status === "idle") return state;
      return { status: "idle", error: null };
    case "reject":
      if (state.status === "busy") return state;
      return { status: "idle", error: event.message };
    case "clear":
      if (state.status === "busy") return state;
      return { status: "idle", error: null };
    default:
      return state;
  }
}

export type BootedWork<Task extends string> =
  { status: "loading" } | ExclusiveWork<Task>;

export type BootedWorkEvent<Task extends string> =
  { type: "loaded" } | ExclusiveWorkEvent<Task>;

/**
 * @notice Onboarding boot plus a single follow-up task (save, generate, or publish).
 */
export function bootedWorkReducer<Task extends string>(
  state: BootedWork<Task>,
  event: BootedWorkEvent<Task>,
): BootedWork<Task> {
  if (event.type === "loaded") {
    return { status: "idle", error: null };
  }
  if (state.status === "loading") return state;
  return exclusiveWorkReducer(state, event);
}

export type OnboardingTask = "saving" | "generating" | "publishing";

export const onboardingWorkReducer = (
  state: BootedWork<OnboardingTask>,
  event: BootedWorkEvent<OnboardingTask>,
): BootedWork<OnboardingTask> => bootedWorkReducer(state, event);

export type StudioTask =
  | "listing"
  | "scanning"
  | "chatting"
  | "discovering"
  | "extracting"
  | "publishing";

/**
 * @notice Interview chat is in flight when the AI SDK has submitted or is streaming.
 * Those two statuses are one phase for the new-card page.
 */
export function interviewChatBusy(chatStatus: string): boolean {
  return chatStatus === "submitted" || chatStatus === "streaming";
}

export const studioWorkReducer = (
  state: ExclusiveWork<StudioTask>,
  event: ExclusiveWorkEvent<StudioTask>,
): ExclusiveWork<StudioTask> => exclusiveWorkReducer(state, event);

export type QuestionImportTask = "connecting" | "analyzing";

export const questionImportReducer = (
  state: ExclusiveWork<QuestionImportTask>,
  event: ExclusiveWorkEvent<QuestionImportTask>,
): ExclusiveWork<QuestionImportTask> => exclusiveWorkReducer(state, event);

export type OrgActivity =
  "joining" | "creating-org" | "creating-team" | "inviting" | "saving-settings";

export type RefreshableActivity<Task extends string> =
  | { status: "loading" }
  | { status: "idle"; error: string | null }
  | { status: "busy"; task: Task };

export type RefreshableActivityEvent<Task extends string> =
  | { type: "reload" }
  | { type: "loaded" }
  | { type: "start"; task: Task }
  | { type: "fail"; message: string }
  | { type: "settle" };

/**
 * @notice Organisation screen. Refresh replaces any in-flight activity.
 * Settling an already-failed action does not clear the error.
 */
export function refreshableActivityReducer<Task extends string>(
  state: RefreshableActivity<Task>,
  event: RefreshableActivityEvent<Task>,
): RefreshableActivity<Task> {
  switch (event.type) {
    case "reload":
      return { status: "loading" };
    case "loaded":
      return { status: "idle", error: null };
    case "start":
      if (state.status !== "idle") return state;
      return { status: "busy", task: event.task };
    case "fail":
      if (state.status === "loading") return state;
      return { status: "idle", error: event.message };
    case "settle":
      if (state.status !== "busy") return state;
      return { status: "idle", error: null };
    default:
      return state;
  }
}

export const orgActivityReducer = (
  state: RefreshableActivity<OrgActivity>,
  event: RefreshableActivityEvent<OrgActivity>,
): RefreshableActivity<OrgActivity> => refreshableActivityReducer(state, event);

export type GithubRetrieveTask = "connecting" | "retrieving";

export type NoticeTask<Task extends string> =
  | { status: "idle"; error: string | null; notice: string | null }
  | { status: "busy"; task: Task };

export type NoticeTaskEvent<Task extends string> =
  | { type: "begin"; task: Task }
  | { type: "succeed"; notice: string | null }
  | { type: "fail"; message: string }
  | { type: "clear" };

/**
 * @notice One async task with a single error/notice banner.
 * Beginning a task replaces the previous one, so two tasks are never both active.
 * `succeed` may also set a notice while idle (e.g. after confirming an import).
 */
export function noticeTaskReducer<Task extends string>(
  state: NoticeTask<Task>,
  event: NoticeTaskEvent<Task>,
): NoticeTask<Task> {
  switch (event.type) {
    case "begin":
      return { status: "busy", task: event.task };
    case "succeed":
      return { status: "idle", error: null, notice: event.notice };
    case "fail":
      return { status: "idle", error: event.message, notice: null };
    case "clear":
      return { status: "idle", error: null, notice: null };
    default:
      return state;
  }
}

export type GithubConnectionPhase = "unknown" | "disconnected" | "connected";

export type GithubRetrieveState =
  | {
      status: "idle";
      connection: GithubConnectionPhase;
      error: string | null;
      notice: string | null;
    }
  | {
      status: "busy";
      task: GithubRetrieveTask;
      connection: GithubConnectionPhase;
    };

export type GithubRetrieveEvent =
  | { type: "begin"; task: GithubRetrieveTask }
  | { type: "succeed"; notice: string | null }
  | { type: "fail"; message: string }
  | { type: "clear" }
  | { type: "link"; connected: boolean }
  | { type: "disconnect" };

/**
 * @notice GitHub connect/retrieve. Connection is a phase of this machine.
 * Connecting forces the disconnected phase so the connect form and the
 * connected tools cannot show together. A status refresh during a task is ignored.
 */
export function githubRetrieveReducer(
  state: GithubRetrieveState,
  event: GithubRetrieveEvent,
): GithubRetrieveState {
  switch (event.type) {
    case "begin":
      if (event.task === "connecting") {
        return {
          status: "busy",
          task: "connecting",
          connection: "disconnected",
        };
      }
      return {
        status: "busy",
        task: "retrieving",
        connection:
          state.connection === "connected" ? "connected" : "disconnected",
      };
    case "link":
      if (state.status === "busy" && state.task === "retrieving") return state;
      return {
        status: "idle",
        connection: event.connected ? "connected" : "disconnected",
        error: null,
        notice: state.status === "idle" ? state.notice : null,
      };
    case "disconnect":
      return {
        status: "idle",
        connection: "disconnected",
        error: null,
        notice: null,
      };
    case "succeed":
      return {
        status: "idle",
        connection:
          state.connection === "connected" ? "connected" : "disconnected",
        error: null,
        notice: event.notice,
      };
    case "fail":
      return {
        status: "idle",
        connection:
          state.connection === "connected" ? "connected" : "disconnected",
        error: event.message,
        notice: null,
      };
    case "clear":
      return {
        status: "idle",
        connection: state.connection,
        error: null,
        notice: null,
      };
    default:
      return state;
  }
}

export type ConnectionDrawerTask =
  | "connecting"
  | "disconnecting"
  | "listing-repos"
  | "listing-resources"
  | "uploading"
  | "verifying-key"
  | "extracting";

export const connectionDrawerReducer = (
  state: NoticeTask<ConnectionDrawerTask>,
  event: NoticeTaskEvent<ConnectionDrawerTask>,
): NoticeTask<ConnectionDrawerTask> => noticeTaskReducer(state, event);

export type VoicePhase = "idle" | "listening" | "transcribing";

export type VoiceCapture = {
  phase: VoicePhase;
  hint: string | null;
};

export type VoiceCaptureEvent =
  | { type: "listen" }
  | { type: "stop" }
  | { type: "block"; hint: string }
  | { type: "transcribe-start" }
  | { type: "transcribe-end" };

/**
 * @notice Microphone capture. Listening and clip transcription cannot overlap.
 * Ending a transcription that was interrupted by a new listen is ignored.
 */
export function voiceCaptureReducer(
  state: VoiceCapture,
  event: VoiceCaptureEvent,
): VoiceCapture {
  switch (event.type) {
    case "listen":
      if (state.phase === "listening") return state;
      return { phase: "listening", hint: null };
    case "stop":
      if (state.phase !== "listening") return state;
      return { ...state, phase: "idle" };
    case "block":
      return { phase: "idle", hint: event.hint };
    case "transcribe-start":
      if (state.phase === "listening") return state;
      return { ...state, phase: "transcribing" };
    case "transcribe-end":
      if (state.phase !== "transcribing") return state;
      return { ...state, phase: "idle" };
    default:
      return state;
  }
}

export type InvitationStatus = "pending" | "accepted" | "revoked";

export type InvitationEvent = "accept" | "revoke" | "reopen";

/**
 * @notice Card and organisation invitations.
 * Accept is refused after revoke. Reopen is the only way back to pending.
 */
export function transitionInvitation(
  from: InvitationStatus,
  event: InvitationEvent,
): InvitationStatus {
  switch (event) {
    case "accept":
      if (from === "revoked") {
        throw new Error("This invitation has been revoked.");
      }
      return "accepted";
    case "revoke":
      return "revoked";
    case "reopen":
      return "pending";
    default:
      return from;
  }
}

export type JoinRequestStatus = "pending" | "approved" | "declined";

/**
 * @notice Organisation join requests leave pending once. A second decision is rejected.
 */
export function transitionJoinRequest(
  from: JoinRequestStatus,
  action: "approve" | "decline",
): JoinRequestStatus {
  if (from !== "pending") {
    throw new Error(`Join request is already ${from}.`);
  }
  return action === "approve" ? "approved" : "declined";
}

export type SuggestionStatus = "pending" | "approved" | "dismissed";

/**
 * @notice Card suggestions can be approved or dismissed only while pending.
 */
export function transitionSuggestion(
  from: SuggestionStatus,
  action: "approve" | "dismiss",
): SuggestionStatus {
  if (from !== "pending") {
    throw new Error(`Suggestion is already ${from}.`);
  }
  return action === "approve" ? "approved" : "dismissed";
}

export type FetchResult<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "failed"; message: string };

export type FetchResultEvent<T> =
  | { type: "load" }
  | { type: "ready"; data: T }
  | { type: "fail"; message: string };

/**
 * @notice A catalog fetch is loading, ready, or failed.
 * Loading replaces any previous payload. Failure is not an empty catalog.
 */
export function fetchResultReducer<T>(
  _state: FetchResult<T>,
  event: FetchResultEvent<T>,
): FetchResult<T> {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "ready":
      return { status: "ready", data: event.data };
    case "fail":
      return { status: "failed", message: event.message };
    default:
      return _state;
  }
}

/**
 * @notice Timestamps record when the current invitation phase was entered.
 * Pending clears both. Accept keeps only acceptedAt. Revoke keeps only revokedAt.
 */
export function invitationPhaseStamps(
  status: InvitationStatus,
  enteredAt: string,
): { acceptedAt?: string; revokedAt?: string } {
  if (status === "accepted") return { acceptedAt: enteredAt };
  if (status === "revoked") return { revokedAt: enteredAt };
  return {};
}

export type StoredGithubConnection = {
  accessToken: string;
  username?: string;
  orgs?: string[];
  connectedAt: string;
};

/**
 * @notice One GitHub connection. A nested token wins. A legacy token is copied
 * in only when the nested token is missing. No token means disconnected.
 */
export function canonicalGithubConnection(input: {
  nested?: {
    accessToken?: string | null;
    username?: string | null;
    orgs?: string[] | null;
    connectedAt?: string | null;
  } | null;
  legacyToken?: string | null;
  legacyUsername?: string | null;
  legacyOrgs?: string[] | null;
  now: string;
}): StoredGithubConnection | null {
  const token =
    input.nested?.accessToken?.trim() || input.legacyToken?.trim() || "";
  if (!token) return null;
  const username =
    input.nested?.username?.trim() ||
    input.legacyUsername?.trim() ||
    undefined;
  const nestedOrgs = (input.nested?.orgs || []).map((org) => org.trim()).filter(Boolean);
  const legacyOrgs = (input.legacyOrgs || []).map((org) => org.trim()).filter(Boolean);
  const orgs = nestedOrgs.length > 0 ? nestedOrgs : legacyOrgs;
  return {
    accessToken: token,
    username,
    orgs: orgs.length > 0 ? orgs : undefined,
    connectedAt: input.nested?.connectedAt || input.now,
  };
}

export type ConnectorSetupPhase = "completed" | "missing_access";

/**
 * @notice Build one phase per connector. An id in both lists is missing access.
 */
export function connectorSetupFromLists(
  completed: string[] = [],
  missing: string[] = [],
): Record<string, ConnectorSetupPhase> {
  const map: Record<string, ConnectorSetupPhase> = {};
  for (const id of completed) {
    const clean = id.trim();
    if (clean) map[clean] = "completed";
  }
  for (const id of missing) {
    const clean = id.trim();
    if (clean) map[clean] = "missing_access";
  }
  return map;
}

/**
 * @notice Replace one side of the map. An id named in both updates ends missing access.
 */
export function applyConnectorSetupUpdate(
  current: Record<string, ConnectorSetupPhase>,
  update: { completed?: string[]; missing?: string[] },
): Record<string, ConnectorSetupPhase> {
  const next = { ...current };
  if (update.completed) {
    for (const [id, phase] of Object.entries(next)) {
      if (phase === "completed") delete next[id];
    }
    for (const id of update.completed) {
      const clean = id.trim();
      if (clean) next[clean] = "completed";
    }
  }
  if (update.missing) {
    for (const [id, phase] of Object.entries(next)) {
      if (phase === "missing_access") delete next[id];
    }
    for (const id of update.missing) {
      const clean = id.trim();
      if (clean) next[clean] = "missing_access";
    }
  }
  return next;
}

export function connectorSetupLists(
  map: Record<string, ConnectorSetupPhase>,
): {
  completedConnectorIds: string[];
  missingAccessConnectorIds: string[];
} {
  const completedConnectorIds: string[] = [];
  const missingAccessConnectorIds: string[] = [];
  for (const [id, phase] of Object.entries(map)) {
    if (phase === "completed") completedConnectorIds.push(id);
    else missingAccessConnectorIds.push(id);
  }
  return { completedConnectorIds, missingAccessConnectorIds };
}

export function readConnectorSetup(inv: {
  connectorSetup?: Record<string, ConnectorSetupPhase> | null;
  completedConnectorIds?: string[] | null;
  missingAccessConnectorIds?: string[] | null;
}): Record<string, ConnectorSetupPhase> {
  if (inv.connectorSetup) {
    const clean: Record<string, ConnectorSetupPhase> = {};
    for (const [id, phase] of Object.entries(inv.connectorSetup)) {
      if (phase === "completed" || phase === "missing_access") {
        clean[id] = phase;
      }
    }
    if (Object.keys(clean).length > 0) return clean;
  }
  return connectorSetupFromLists(
    inv.completedConnectorIds || [],
    inv.missingAccessConnectorIds || [],
  );
}

export type AccessRequestStatus = "open" | "resolved";

/**
 * @notice An access request leaves open once. A second resolve is rejected.
 */
export function transitionAccessRequest(
  from: AccessRequestStatus,
  action: "resolve",
): AccessRequestStatus {
  if (from !== "open") {
    throw new Error(`Access request is already ${from}.`);
  }
  return action === "resolve" ? "resolved" : from;
}

export function accessRequestIdentity(input: {
  cardId: string;
  requesterEmail: string;
  requestType: string;
  connectorName?: string | null;
  resourceName?: string | null;
}): string {
  return [
    input.cardId,
    input.requesterEmail.trim().toLowerCase(),
    input.requestType,
    input.connectorName?.trim() || "",
    input.resourceName?.trim() || "",
  ].join("\n");
}

export type OnboardingStep = "account" | "organisation" | "done";

/**
 * @notice Setup progress is one step. A stored step is clamped so "done"
 * requires a name, a role, and an organisation. The old boolean is only a
 * fallback for rows that have not been rewritten.
 */
export function onboardingStepFromRecord(input: {
  onboardingStep?: string | null;
  onboardingCompleted?: boolean | null;
  name?: string | null;
  role?: string | null;
  activeOrgId?: string | null;
}): OnboardingStep {
  const profile = Boolean(input.name?.trim() && input.role?.trim());
  const org = Boolean(input.activeOrgId);
  const stored = input.onboardingStep;
  const step: OnboardingStep =
    stored === "done" || stored === "organisation" || stored === "account"
      ? stored
      : input.onboardingCompleted
        ? "organisation"
        : "account";
  if (!profile || step === "account") return "account";
  return org ? "done" : "organisation";
}

export function onboardingCompletedFromStep(step: OnboardingStep): boolean {
  return step !== "account";
}

/**
 * @notice Finishing the profile moves account → organisation, or → done when an org is already active.
 */
export function completeOnboardingProfile(input: {
  name?: string | null;
  role?: string | null;
  activeOrgId?: string | null;
}): OnboardingStep {
  if (!input.name?.trim() || !input.role?.trim()) return "account";
  return input.activeOrgId ? "done" : "organisation";
}

/**
 * @notice Gaining or losing an organisation moves organisation ↔ done.
 * The account step stays put until the profile is finished.
 */
export function onboardingAfterOrgChange(
  step: OnboardingStep,
  activeOrgId?: string | null,
): OnboardingStep {
  if (step === "account") return "account";
  return activeOrgId ? "done" : "organisation";
}

/**
 * @notice A share code is on only when a code string is stored and the old
 * switch is not explicitly off. A missing switch does not invent a code.
 */
export function readableInviteCode(org: {
  inviteCode?: string | null;
  inviteCodeEnabled?: boolean | null;
}): string | null {
  const code = org.inviteCode?.trim() || "";
  if (!code || org.inviteCodeEnabled === false) return null;
  return code;
}

/**
 * @notice Next stored code. Disabling drops the string. Regenerating replaces it.
 * Turning the code on keeps the current code, or mints one when none is active.
 */
export function nextInviteCode(input: {
  inviteCode?: string | null;
  inviteCodeEnabled?: boolean | null;
  enable?: boolean;
  regenerate?: boolean;
  mint: () => string;
}): string | undefined {
  if (input.enable === false) return undefined;
  const current = readableInviteCode(input) || undefined;
  if (input.regenerate) return input.mint();
  if (input.enable === true) return current || input.mint();
  return current;
}
