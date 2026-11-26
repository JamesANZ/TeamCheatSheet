import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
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

  // 4. Test Clean /mcp OAuth 2.1 + PKCE + ChatGPT/Claude Search/Resources/Instructions + Cursor Deep Link
  const unauthMcp = await fetch(`${urlB}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
  });
  assert.equal(unauthMcp.status, 401);
  assert.match(
    unauthMcp.headers.get("www-authenticate") || "",
    /oauth-protected-resource/,
  );

  const prm = await (
    await fetch(`${urlB}/.well-known/oauth-protected-resource`)
  ).json();
  assert.equal(prm.resource, `${urlB}/mcp`);

  const asMeta = await (
    await fetch(`${urlB}/.well-known/oauth-authorization-server`)
  ).json();
  assert.equal(
    asMeta.authorization_endpoint,
    `${urlB}/api/mcp/oauth/authorize`,
  );
  assert.equal(asMeta.token_endpoint, `${urlB}/api/mcp/oauth/token`);

  const dcrRes = await fetch(asMeta.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "ChatGPT Connector",
      redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
    }),
  });
  assert.equal(dcrRes.status, 201);
  const { client_id } = await dcrRes.json();
  assert.ok(client_id);

  // PKCE S256 challenge + authorize redirect using James's session cookie
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";

  const authzUrl = new URL(asMeta.authorization_endpoint);
  authzUrl.searchParams.set("response_type", "code");
  authzUrl.searchParams.set("client_id", client_id);
  authzUrl.searchParams.set("redirect_uri", redirectUri);
  authzUrl.searchParams.set("code_challenge", codeChallenge);
  authzUrl.searchParams.set("code_challenge_method", "S256");
  authzUrl.searchParams.set("state", "xyz123");

  const authzRes = await fetch(authzUrl.toString(), {
    headers: { Cookie: jar.header() },
    redirect: "manual",
  });
  assert.equal(authzRes.status, 307);
  const redirectedTo = new URL(authzRes.headers.get("location"));
  assert.equal(redirectedTo.searchParams.get("state"), "xyz123");
  const authCode = redirectedTo.searchParams.get("code");
  assert.ok(authCode);

  // Exchange PKCE code for stateless Bearer access_token on Instance A (different serverless container!)
  const tokenExchangeRes = await fetch(`${urlA}/api/mcp/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: authCode,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  assert.equal(tokenExchangeRes.status, 200);
  const tokenBundle = await tokenExchangeRes.json();
  assert.ok(tokenBundle.access_token.startsWith("tcs_at."));

  // Publish a card on Instance B for James
  const cardRes = await fetch(`${urlB}/api/cards`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: jar.header(),
    },
    body: JSON.stringify({
      title: "Smart Contracts & Integrations",
      orgId: aplusOrg.id,
      department: "Engineering",
      tagline: "Main asset smart contracts and deploy rules",
      summary:
        "Latest main asset smart contract lives in APlusFinance/contracts.",
      outOfScope: "Ping James for multisig execution.",
      concepts: [
        {
          name: "Main Asset Contract",
          summary: "Lives in contracts/src/MainAssetVault.sol",
          details: "Deployed via deterministic factory.",
          relatedConceptNames: [],
        },
      ],
      rules: [
        {
          title: "Latest Version Branch",
          instruction: "Check main branch in APlusFinance/contracts.",
          conceptNames: ["Main Asset Contract"],
        },
      ],
      exampleQuestions: [
        {
          question: "Where is the main asset smart contract?",
          whyItMatters: "Audit & integration reference",
          investigationHint: "Check APlusFinance/contracts",
          conceptNames: ["Main Asset Contract"],
        },
      ],
      toolConnectors: [],
    }),
  });
  assert.equal(cardRes.status, 201);

  // Call clean /mcp with OAuth Bearer token: initialize + notifications/initialized + search + resources/list
  const initMcpRes = await fetch(`${urlB}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenBundle.access_token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
  });
  assert.equal(initMcpRes.status, 200);
  const initMcpJson = await initMcpRes.json();
  assert.match(initMcpJson.result.instructions, /TeamCheatSheet/);
  assert.match(
    initMcpJson.result.instructions,
    /Smart Contracts & Integrations/,
  );

  const notifRes = await fetch(`${urlB}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenBundle.access_token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "notifications/initialized",
    }),
  });
  assert.equal(notifRes.status, 202);

  const searchMcpRes = await fetch(`${urlB}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenBundle.access_token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "search",
        arguments: { query: "Find team cheat sheet skill cards" },
      },
    }),
  });
  assert.equal(searchMcpRes.status, 200);
  const searchPayload = JSON.parse(
    (await searchMcpRes.json()).result.content[0].text,
  );
  assert.equal(searchPayload.results.length, 1);
  assert.match(
    searchPayload.results[0].title,
    /Smart Contracts & Integrations/,
  );

  // Verify GET /api/mcp setup bundle includes cleanMcpUrl, cursorDeepLinkUrl, and claudeCodeCommand
  const setupBundle = await (
    await fetch(`${urlB}/api/mcp`, { headers: { Cookie: jar.header() } })
  ).json();
  assert.equal(setupBundle.cleanMcpUrl, `${urlB}/mcp`);
  assert.match(
    setupBundle.cursorDeepLinkUrl,
    /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install/,
  );
  assert.match(setupBundle.claudeCodeCommand, /^claude mcp add/);
});
