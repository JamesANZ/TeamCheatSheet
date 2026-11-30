import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acceptableResourceReducer,
  exclusiveWorkReducer,
  githubRetrieveReducer,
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
      { status: "idle", error: null, notice: null },
      { type: "begin", task: "connecting" },
    );
    const retrieving = githubRetrieveReducer(connecting, {
      type: "begin",
      task: "retrieving",
    });
    assert.deepEqual(retrieving, { status: "busy", task: "retrieving" });
    const done = githubRetrieveReducer(retrieving, {
      type: "succeed",
      notice: "Auto-filled 2 repositories",
    });
    assert.equal(done.status, "idle");
    if (done.status === "idle") {
      assert.equal(done.error, null);
      assert.equal(done.notice, "Auto-filled 2 repositories");
    }
  });

  it("clears banners and allows succeed while idle", () => {
    const failed = githubRetrieveReducer(
      { status: "idle", error: null, notice: null },
      { type: "fail", message: "boom" },
    );
    assert.deepEqual(githubRetrieveReducer(failed, { type: "clear" }), {
      status: "idle",
      error: null,
      notice: null,
    });
    assert.deepEqual(
      githubRetrieveReducer(
        { status: "idle", error: null, notice: null },
        { type: "succeed", notice: "Imported 2 skills" },
      ),
      { status: "idle", error: null, notice: "Imported 2 skills" },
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
