/**
 * @title Stateless MCP OAuth 2.1 Token & PKCE Helpers
 * @notice Issues and verifies HMAC-SHA256 authorization codes, PKCE challenges, and bearer tokens for clean `/mcp` URLs.
 */
import crypto from "node:crypto";

function getSigningSecret(): string {
  return (
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "tcs-mcp-oauth-signing-secret-v1"
  );
}

function hmacBase64Url(input: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(input)
    .digest("base64url");
}

export interface McpTokenPayload {
  kind: "code" | "access" | "refresh";
  userId: string;
  email: string;
  personalMcpToken?: string;
  redirectUri?: string;
  codeChallenge?: string;
  codeChallengeMethod?: "S256" | "plain";
  exp: number;
}

function signPayload(prefix: string, payload: McpTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = hmacBase64Url(`${prefix}.${encoded}`);
  return `${prefix}.${encoded}.${sig}`;
}

function verifyPayload(
  expectedPrefix: string,
  expectedKind: McpTokenPayload["kind"],
  rawToken: string,
): McpTokenPayload | null {
  const parts = rawToken.trim().split(".");
  if (parts.length !== 3) return null;
  const [prefix, encoded, sig] = parts;
  if (prefix !== expectedPrefix) return null;

  const expectedSig = hmacBase64Url(`${prefix}.${encoded}`);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as McpTokenPayload;
    if (parsed.kind !== expectedKind) return null;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) return null;
    if (!parsed.userId || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signMcpAuthCode(input: {
  userId: string;
  email: string;
  personalMcpToken?: string;
  redirectUri: string;
  codeChallenge?: string;
  codeChallengeMethod?: "S256" | "plain";
}): string {
  return signPayload("tcs_code", {
    kind: "code",
    userId: input.userId,
    email: input.email,
    personalMcpToken: input.personalMcpToken,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: input.codeChallengeMethod || "S256",
    exp: Date.now() + 10 * 60 * 1000,
  });
}

export function verifyMcpAuthCode(code: string): McpTokenPayload | null {
  return verifyPayload("tcs_code", "code", code);
}

export function verifyPkceCodeVerifier(
  codeVerifier: string | undefined,
  codeChallenge: string | undefined,
  method: "S256" | "plain" = "S256",
): boolean {
  if (!codeChallenge) return true;
  if (!codeVerifier) return false;
  if (method === "plain") {
    return codeVerifier === codeChallenge;
  }
  const computed = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return computed === codeChallenge;
}

export function signMcpAccessToken(input: {
  userId: string;
  email: string;
  personalMcpToken?: string;
}): string {
  return signPayload("tcs_at", {
    kind: "access",
    userId: input.userId,
    email: input.email,
    personalMcpToken: input.personalMcpToken,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  });
}

export function signMcpRefreshToken(input: {
  userId: string;
  email: string;
  personalMcpToken?: string;
}): string {
  return signPayload("tcs_rt", {
    kind: "refresh",
    userId: input.userId,
    email: input.email,
    personalMcpToken: input.personalMcpToken,
    exp: Date.now() + 180 * 24 * 60 * 60 * 1000,
  });
}

export function verifyMcpAccessToken(token: string): McpTokenPayload | null {
  return verifyPayload("tcs_at", "access", token);
}

export function verifyMcpRefreshToken(token: string): McpTokenPayload | null {
  return verifyPayload("tcs_rt", "refresh", token);
}

export function resolvePublicOrigin(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || req.headers.get("host")?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const parsed = new URL(req.url);
  if (host) {
    const proto = fwdProto || parsed.protocol.replace(/:$/, "") || "https";
    return `${proto}://${host}`;
  }
  return parsed.origin;
}

export const MCP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
};
