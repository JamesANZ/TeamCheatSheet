/**
 * @title Google Drive OAuth Callback
 * @notice Exchanges Google OAuth authorization code and stores read-only Drive tokens on the creator's server profile.
 */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { updateUserConnection } from "@/lib/neo4j/graph-repository";
import { verifyGoogleDriveToken } from "@/lib/connectors/google-drive";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookieStore = await cookies();
  const rawState = cookieStore.get("tcs_google_oauth_state")?.value;
  cookieStore.delete("tcs_google_oauth_state");

  let returnTo = "/settings/profile";
  let expectedNonce = "";
  if (rawState) {
    try {
      const parsed = JSON.parse(rawState) as {
        nonce?: string;
        returnTo?: string;
      };
      expectedNonce = parsed.nonce || "";
      if (parsed.returnTo?.startsWith("/")) {
        returnTo = parsed.returnTo;
      }
    } catch {
      // Ignore malformed state cookie
    }
  }

  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", origin));
  }

  if (
    !code ||
    !state ||
    !expectedNonce ||
    state !== expectedNonce ||
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.GOOGLE_CLIENT_SECRET
  ) {
    const dest = new URL(returnTo, origin);
    dest.searchParams.set("google_error", "oauth_failed");
    return NextResponse.redirect(dest);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${origin}/api/connectors/google/callback`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      throw new Error("Token exchange failed");
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
    };
    if (!tokenJson.access_token) {
      throw new Error("No access token returned");
    }

    const { email } = await verifyGoogleDriveToken(tokenJson.access_token);
    await updateUserConnection(user.id, "google_drive", {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      email,
      connectedAt: new Date().toISOString(),
    });

    const dest = new URL(returnTo, origin);
    dest.searchParams.set("google_connected", "1");
    return NextResponse.redirect(dest);
  } catch {
    const dest = new URL(returnTo, origin);
    dest.searchParams.set("google_error", "exchange_failed");
    return NextResponse.redirect(dest);
  }
}
