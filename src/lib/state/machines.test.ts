import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acceptableResourceReducer,
  exclusiveWorkReducer,
  applyConnectorSetupUpdate,
  canonicalGithubConnection,
  connectorSetupFromLists,
  fetchResultReducer,
  githubRetrieveReducer,
  interviewChatBusy,
  invitationPhaseStamps,
  nextInviteCode,
  onboardingAfterOrgChange,
  onboardingCompletedFromStep,
  onboardingStepFromRecord,
  readableInviteCode,
  transitionAccessRequest,
  guardedResourceReducer,
  onboardingWorkReducer,
  orgActivityReducer,
  profilePhaseReducer,
  questionImportReducer,
  remoteDataReducer,
  setupResourceReducer,
  studioWorkReducer,
  submitReducer,
  transitionInvitation,
  transitionJoinRequest,
  transitionSuggestion,
  voiceCaptureReducer,
} from "./machines.ts";

describe("submit", () => {
  it("ignores a second submit while one is in flight", () => {
    const submitting = submitReducer({ status: "idle" }, { type: "submit" });
    assert.deepEqual(submitting, { status: "submitting" });
    assert.deepEqual(submitReducer(submitting, { type: "submit" }), submitting);
  });

  it("records an error only as the error phase", () => {
    const next = submitReducer(
      { status: "submitting" },
      { type: "fail", message: "Invalid email or password." },
    );
    assert.deepEqual(next, {
      status: "error",
      message: "Invalid email or password.",
    });
  });
});

describe("profile phase", () => {
  it("does not show saved and error together", () => {
    const saved = profilePhaseReducer(
      { status: "saving" },
      { type: "succeed" },
    );
    assert.equal(saved.status, "saved");
    const failed = profilePhaseReducer(
      { status: "saving" },
      { type: "fail", message: "nope" },
    );
    assert.equal(failed.status, "error");
  });

  it("ignores a stale dismiss while a new save is running", () => {
    const saving = profilePhaseReducer({ status: "saved" }, { type: "save" });
    assert.deepEqual(profilePhaseReducer(saving, { type: "dismiss" }), saving);
  });
});

describe("remote and guarded resources", () => {
  it("replaces a ready card with denial instead of keeping both", () => {
    const ready = guardedResourceReducer(
      { status: "loading" },
      { type: "ready", data: { id: "card" } },
    );
    const denied = guardedResourceReducer(ready, {
      type: "deny",
      message: "Private",
      stub: { id: "card" },
    });
    assert.equal(denied.status, "denied");
    assert.equal(
      guardedResourceReducer(denied, { type: "request-sent" }).status ===
        "denied" &&
        guardedResourceReducer(denied, { type: "request-sent" }).status,
      "denied",
    );
    const sent = guardedResourceReducer(denied, { type: "request-sent" });
    assert.equal(sent.status, "denied");
    if (sent.status === "denied") {
      assert.equal(sent.accessRequest, "sent");
    }
  });

  it("keeps invite data when accept fails", () => {
    const ready = acceptableResourceReducer(
      { status: "loading" },
      { type: "ready", data: { org: "Acme" } },
    );
    const accepting = acceptableResourceReducer(ready, { type: "accept" });
    const failed = acceptableResourceReducer(accepting, {
      type: "accept-failed",
      message: "Network error",
    });
    assert.equal(failed.status, "ready");
    if (failed.status === "ready") {
      assert.deepEqual(failed.data, { org: "Acme" });
      assert.equal(failed.accept, "error");
    }
  });

  it("allows only one setup task", () => {
    const ready = setupResourceReducer(
      { status: "loading" },
      { type: "ready", data: { token: "t" } },
    );
    const checking = setupResourceReducer(ready, {
      type: "start-task",
      task: "checking-github",
    });
    assert.deepEqual(
      setupResourceReducer(checking, { type: "start-task", task: "saving" }),
      checking,
    );
  });

  it("marks a missing overview separately from loading", () => {
    assert.deepEqual(
      remoteDataReducer({ status: "loading" }, { type: "missing" }),
      {
        status: "missing",
      },
    );
  });
});

describe("exclusive work", () => {
  it("refuses generating while saving, and keeps an error after done", () => {
    const saving = onboardingWorkReducer(
      { status: "idle", error: null },
      { type: "start", task: "saving" },
    );
    assert.deepEqual(
      onboardingWorkReducer(saving, { type: "start", task: "generating" }),
      saving,
    );
    const failed = onboardingWorkReducer(saving, {
      type: "fail",
      message: "Could not save profile.",
    });
    assert.deepEqual(onboardingWorkReducer(failed, { type: "done" }), failed);
  });

  it("keeps studio tasks mutually exclusive", () => {
    const extracting = studioWorkReducer(
      { status: "idle", error: null },
      { type: "start", task: "extracting" },
    );
    assert.deepEqual(
      studioWorkReducer(extracting, { type: "start", task: "publishing" }),
      extracting,
    );
  });

  it("does not connect Slack and analyze at the same time", () => {
    const connecting = questionImportReducer(
      { status: "idle", error: null },
      { type: "start", task: "connecting" },
    );
    assert.deepEqual(
      questionImportReducer(connecting, { type: "start", task: "analyzing" }),
      connecting,
    );
  });

  it("runs one organisation activity at a time", () => {
    const joining = orgActivityReducer(
      { status: "idle", error: null },
      { type: "start", task: "joining" },
    );
    assert.deepEqual(
      orgActivityReducer(joining, { type: "start", task: "creating-org" }),
      joining,
    );
    const failed = orgActivityReducer(joining, {
      type: "fail",
      message: "Could not join organisation.",
    });
    assert.deepEqual(orgActivityReducer(failed, { type: "settle" }), failed);
    assert.equal(
      orgActivityReducer(failed, { type: "reload" }).status,
      "loading",
    );
  });
});

describe("github retrieve and voice", () => {
  it("moves from connecting to retrieving without leaving both active", () => {
    const connecting = githubRetrieveReducer(
      {
        status: "idle",
        connection: "unknown",
        error: null,
        notice: null,
      },
      { type: "begin", task: "connecting" },
    );
    assert.equal(connecting.connection, "disconnected");
    const linked = githubRetrieveReducer(connecting, {
      type: "link",
      connected: true,
    });
    assert.equal(linked.status, "idle");
    if (linked.status === "idle") {
      assert.equal(linked.connection, "connected");
    }
    const retrieving = githubRetrieveReducer(linked, {
      type: "begin",
      task: "retrieving",
    });
    assert.deepEqual(retrieving, {
      status: "busy",
      task: "retrieving",
      connection: "connected",
    });
    const done = githubRetrieveReducer(retrieving, {
      type: "succeed",
      notice: "Auto-filled 2 repositories",
    });
    assert.equal(done.status, "idle");
    if (done.status === "idle") {
      assert.equal(done.connection, "connected");
      assert.equal(done.error, null);
      assert.equal(done.notice, "Auto-filled 2 repositories");
    }
  });

  it("does not flip connection while a retrieve is running", () => {
    const retrieving = githubRetrieveReducer(
      {
        status: "idle",
        connection: "connected",
        error: null,
        notice: null,
      },
      { type: "begin", task: "retrieving" },
    );
    assert.deepEqual(
      githubRetrieveReducer(retrieving, { type: "link", connected: false }),
      retrieving,
    );
  });

  it("clears banners and allows succeed while idle", () => {
    const idle = {
      status: "idle" as const,
      connection: "disconnected" as const,
      error: null,
      notice: null,
    };
    const failed = githubRetrieveReducer(idle, { type: "fail", message: "boom" });
    assert.deepEqual(githubRetrieveReducer(failed, { type: "clear" }), idle);
    assert.deepEqual(
      githubRetrieveReducer(idle, { type: "succeed", notice: "Imported 2 skills" }),
      { ...idle, notice: "Imported 2 skills" },
    );
  });

  it("does not end a transcription over a new listening session", () => {
    const listening = voiceCaptureReducer(
      { phase: "idle", hint: null },
      { type: "listen" },
    );
    const idle = voiceCaptureReducer(listening, { type: "stop" });
    const transcribing = voiceCaptureReducer(idle, {
      type: "transcribe-start",
    });
    const interrupted = voiceCaptureReducer(transcribing, { type: "listen" });
    assert.equal(interrupted.phase, "listening");
    assert.equal(
      voiceCaptureReducer(interrupted, { type: "transcribe-end" }).phase,
      "listening",
    );
    assert.equal(
      voiceCaptureReducer(
        { phase: "listening", hint: null },
        { type: "transcribe-start" },
      ).phase,
      "listening",
    );
  });
});

describe("domain records", () => {
  it("refuses to accept a revoked invitation", () => {
    assert.throws(() => transitionInvitation("revoked", "accept"), /revoked/);
    assert.equal(transitionInvitation("pending", "accept"), "accepted");
    assert.equal(transitionInvitation("accepted", "revoke"), "revoked");
    assert.equal(transitionInvitation("revoked", "reopen"), "pending");
  });

  it("reviews a join request or suggestion only once", () => {
    assert.equal(transitionJoinRequest("pending", "approve"), "approved");
    assert.throws(
      () => transitionJoinRequest("approved", "decline"),
      /already/,
    );
    assert.equal(transitionSuggestion("pending", "dismiss"), "dismissed");
    assert.throws(
      () => transitionSuggestion("dismissed", "approve"),
      /already/,
    );
  });
});

describe("stored phases", () => {
  it("keeps only the timestamp for the current invitation phase", () => {
    assert.deepEqual(invitationPhaseStamps("accepted", "t1"), {
      acceptedAt: "t1",
    });
    assert.deepEqual(invitationPhaseStamps("revoked", "t2"), {
      revokedAt: "t2",
    });
    assert.deepEqual(invitationPhaseStamps("pending", "t3"), {});
  });

  it("copies a legacy GitHub token once and ignores a username without a token", () => {
    assert.equal(
      canonicalGithubConnection({
        legacyToken: "ghp_old",
        legacyUsername: "ada",
        now: "t",
      })?.accessToken,
      "ghp_old",
    );
    assert.equal(
      canonicalGithubConnection({
        nested: { accessToken: "ghp_new", username: "ada" },
        legacyToken: "ghp_old",
        now: "t",
      })?.accessToken,
      "ghp_new",
    );
    assert.equal(
      canonicalGithubConnection({ legacyUsername: "ada", now: "t" }),
      null,
    );
  });

  it("stores one connector phase and lets missing access win an overlap", () => {
    const folded = connectorSetupFromLists(["repo", "both"], ["both", "slack"]);
    assert.equal(folded.repo, "completed");
    assert.equal(folded.both, "missing_access");
    const replaced = applyConnectorSetupUpdate(folded, {
      completed: ["slack"],
    });
    assert.equal(replaced.slack, "completed");
    assert.equal(replaced.both, "missing_access");
    assert.equal(replaced.repo, undefined);
  });

  it("derives setup from the step instead of a separate boolean", () => {
    assert.equal(
      onboardingStepFromRecord({
        onboardingCompleted: true,
        name: "Ada",
        role: "Owner",
        activeOrgId: "org-1",
      }),
      "done",
    );
    assert.equal(
      onboardingStepFromRecord({
        onboardingCompleted: true,
        name: "Ada",
        role: "Owner",
      }),
      "organisation",
    );
    assert.equal(
      onboardingStepFromRecord({
        onboardingStep: "account",
        name: "Ada",
        role: "Owner",
        activeOrgId: "org-1",
      }),
      "account",
    );
    assert.equal(
      onboardingAfterOrgChange("organisation", "org-1"),
      "done",
    );
    assert.equal(onboardingAfterOrgChange("account", "org-1"), "account");
    assert.equal(onboardingCompletedFromStep("organisation"), true);
    assert.equal(onboardingCompletedFromStep("account"), false);
  });

  it("treats a disabled invite code as absent", () => {
    assert.equal(
      readableInviteCode({ inviteCode: "join_abc", inviteCodeEnabled: false }),
      null,
    );
    assert.equal(readableInviteCode({ inviteCode: "join_abc" }), "join_abc");
    assert.equal(
      nextInviteCode({
        inviteCode: "join_abc",
        inviteCodeEnabled: false,
        enable: false,
        mint: () => "join_new",
      }),
      undefined,
    );
    assert.equal(
      nextInviteCode({
        inviteCode: "join_abc",
        enable: true,
        mint: () => "join_new",
      }),
      "join_abc",
    );
  });

  it("resolves an access request only once", () => {
    assert.equal(transitionAccessRequest("open", "resolve"), "resolved");
    assert.throws(
      () => transitionAccessRequest("resolved", "resolve"),
      /already/,
    );
  });

  it("does not show a failed catalog as an empty connected list", () => {
    const failed = fetchResultReducer<string[]>(
      { status: "loading" },
      { type: "fail", message: "Network error" },
    );
    assert.deepEqual(failed, { status: "failed", message: "Network error" });
    assert.equal(interviewChatBusy("streaming"), true);
    assert.equal(interviewChatBusy("ready"), false);
  });

  it("drops visibility saving when the card reloads", () => {
    const saving = guardedResourceReducer(
      {
        status: "ready",
        data: { id: "card" },
        invite: "idle",
        visibility: "saving",
      },
      { type: "load" },
    );
    assert.deepEqual(saving, { status: "loading" });
  });
});

describe("exclusive work validation", () => {
  it("records a validation error without starting the task", () => {
    assert.deepEqual(
      exclusiveWorkReducer(
        { status: "idle", error: null },
        {
          type: "reject",
          message: "Enter your organisation or company name to continue.",
        },
      ),
      {
        status: "idle",
        error: "Enter your organisation or company name to continue.",
      },
    );
  });
});
