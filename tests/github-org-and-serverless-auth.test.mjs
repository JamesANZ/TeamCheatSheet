import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

async function waitForServer(baseUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/auth/providers`);
      if (res.ok) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} did not become ready in time.`);
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  capture(res) {
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const pair = raw.split(";")[0];
      const eq = pair.indexOf("=");
      if (eq > 0) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (v) this.cookies.set(k, v);
        else this.cookies.delete(k);
      }
    }
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

async function signInWithCredentials(baseUrl, email, password) {
  const jar = new CookieJar();
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
  jar.capture(csrfRes);
  const { csrfToken } = await csrfRes.json();

  const callbackRes = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: jar.header(),
    },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      json: "true",
    }),
    redirect: "manual",
  });
  jar.capture(callbackRes);
  return jar;
}

test("Serverless multi-instance auth resilience (no 401 on cold /onboarding Step 4) & GitHub org matching without work email", async (t) => {
  const tmpDirA = fs.mkdtempSync(path.join(os.tmpdir(), "tcs-e2e-instA-"));
  const tmpDirB = fs.mkdtempSync(path.join(os.tmpdir(), "tcs-e2e-instB-"));
  const sharedSecret = "shared-nextauth-secret-across-serverless-instances-99";

  const portA = 3457;
  const portB = 3458;
  const urlA = `http://127.0.0.1:${portA}`;
  const urlB = `http://127.0.0.1:${portB}`;

  const spawnInstance = (port, dataDir) =>
    spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(port)],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: "production",
          TCS_DATA_DIR: dataDir,
          TCS_DISABLE_NEO4J: "1",
          NEXTAUTH_URL: `http://127.0.0.1:${port}`,
          NEXTAUTH_SECRET: sharedSecret,
          GITHUB_ID: "test-gh-id",
          GITHUB_SECRET: "test-gh-secret",
        },
        stdio: "pipe",
      },
    );

  const procA = spawnInstance(portA, tmpDirA);
  const procB = spawnInstance(portB, tmpDirB);

  t.after(() => {
    procA.kill("SIGTERM");
    procB.kill("SIGTERM");
    fs.rmSync(tmpDirA, { recursive: true, force: true });
    fs.rmSync(tmpDirB, { recursive: true, force: true });
  });

  await Promise.all([waitForServer(urlA), waitForServer(urlB)]);

  // 1. User signs up on Instance A with a personal (non-work) email
  const regRes = await fetch(`${urlA}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "James Sangalli",
      email: "personal.github@gmail.com",
      password: "password123",
      department: "Engineering",
      jobTitle: "Founder / Engineer",
    }),
  });
  assert.equal(regRes.status, 201);

  const jar = await signInWithCredentials(
    urlA,
    "personal.github@gmail.com",
    "password123",
  );

  // 2. Onboarding Step 4 hits COLD Instance B (whose tmpDirB has zero local users!)
  // Previously this returned 401 { error: "Unauthorized" } and wiped the JWT cookie!
  const patchOnColdInstance = await fetch(`${urlB}/api/profile`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: jar.header(),
    },
    body: JSON.stringify({
      name: "James Sangalli",
      workEmail: "james@usdaplus.com",
      department: "Engineering",
      role: "Founder / Engineer",
      whatIOwn: "Smart contracts and protocol architecture",
      onboardingCompleted: true,
    }),
  });
  assert.equal(
    patchOnColdInstance.status,
    200,
    "Cold serverless instance must not return 401 Unauthorized for a valid signed NextAuth session",
  );
  const patchedProfile = await patchOnColdInstance.json();
  assert.equal(patchedProfile.user.workEmail, "james@usdaplus.com");
  assert.equal(patchedProfile.user.onboardingCompleted, true);

  // 3. Test GitHub Org auto-discovery & joining when user signed up with personal email (not @usdaplus.com)
  // Create company org on Instance B with allowedDomain=usdaplus.com and allowedGithubOrg=APlusFinance
  const adminReg = await fetch(`${urlB}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Ops Lead",
      email: "ops@usdaplus.com",
      password: "password123",
      department: "Operations",
    }),
  });
  assert.equal(adminReg.status, 201);
  const adminJar = await signInWithCredentials(
    urlB,
    "ops@usdaplus.com",
    "password123",
  );

  const createOrgRes = await fetch(`${urlB}/api/orgs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminJar.header(),
    },
    body: JSON.stringify({
      name: "A+ Finance",
      allowedDomain: "usdaplus.com",
      allowedGithubOrg: "APlusFinance",
      domainJoinPolicy: "auto_join",
      starterTeams: [{ name: "Engineering" }, { name: "Operations" }],
    }),
  });
  assert.equal(createOrgRes.status, 201);
  const { organization: aplusOrg } = await createOrgRes.json();
  assert.equal(aplusOrg.allowedGithubOrg, "APlusFinance");

  // Seed verified GitHub org membership ("APlusFinance") on James's record in Instance B's local-graph.json
  const statePathB = path.join(tmpDirB, "local-graph.json");
  const rawStateB = JSON.parse(fs.readFileSync(statePathB, "utf8"));
  const jamesRec = rawStateB.users.find(
    (u) => u.email === "personal.github@gmail.com",
  );
  assert.ok(jamesRec);
  jamesRec.githubUsername = "JamesANZ";
  jamesRec.githubOrgs = ["APlusFinance"];
  fs.writeFileSync(statePathB, JSON.stringify(rawStateB, null, 2), "utf8");

  // Restart Instance B so in-memory cache reloads updated githubOrgs from disk
  procB.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
  const procB2 = spawnInstance(portB, tmpDirB);
  t.after(() => procB2.kill("SIGTERM"));
  await waitForServer(urlB);

  // James (signed in as personal.github@gmail.com, NOT @usdaplus.com) fetches /api/profile -> discovers A+ Finance via GitHub org!
  const discoverRes = await fetch(`${urlB}/api/profile`, {
    headers: { Cookie: jar.header() },
  });
  assert.equal(discoverRes.status, 200);
  const discoverJson = await discoverRes.json();
  assert.equal(discoverJson.domainMatchedOrgs.length, 1);
  assert.equal(discoverJson.domainMatchedOrgs[0].id, aplusOrg.id);
  assert.equal(discoverJson.domainMatchedOrgs[0].matchSource, "github_org");
  assert.equal(discoverJson.domainMatchedOrgs[0].matchedValue, "APlusFinance");

  // James joins A+ Finance in 1 click via his verified GitHub org membership!
  const joinRes = await fetch(`${urlB}/api/orgs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: jar.header(),
    },
    body: JSON.stringify({
      action: "join-domain",
      orgId: aplusOrg.id,
    }),
  });
  assert.equal(joinRes.status, 200);
  const joinJson = await joinRes.json();
  assert.equal(joinJson.organization.id, aplusOrg.id);
  const jamesMember = joinJson.organization.members.find(
    (m) => m.userId === jamesRec.id,
  );
  assert.ok(jamesMember, "James should now be a member of A+ Finance");
  assert.equal(
    jamesMember.email,
    "james@usdaplus.com",
    "Member roster should show James's work contact email",
  );
});
