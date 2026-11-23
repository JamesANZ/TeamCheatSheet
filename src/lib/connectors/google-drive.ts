/**
 * @title Google Drive Read-Only Connector Helper
 * @notice Lists and reads scoped Google Drive / Google Docs metadata and excerpts using the card creator's connection.
 */

export interface GoogleDriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
}

export async function verifyGoogleDriveToken(accessToken: string): Promise<{
  email: string;
}> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken.trim()}` },
  });
  if (!res.ok) {
    throw new Error("Google Drive token is invalid or expired.");
  }
  const data = (await res.json()) as { email?: string };
  return { email: data.email || "Google Account" };
}

export async function listGoogleDriveFiles(
  accessToken: string,
  searchQuery?: string,
): Promise<GoogleDriveFileSummary[]> {
  const qParts = ["trashed = false"];
  if (searchQuery?.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    pageSize: "20",
    fields: "files(id, name, mimeType, webViewLink)",
    q: qParts.join(" and "),
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken.trim()}` },
    },
  );

  if (!res.ok) {
    throw new Error("Could not list Google Drive files. Check Drive access.");
  }

  const data = (await res.json()) as { files?: GoogleDriveFileSummary[] };
  return data.files || [];
}

export async function refreshGoogleAccessTokenIfNeeded(conn: {
  accessToken: string;
  refreshToken?: string;
}): Promise<string> {
  if (
    !conn.refreshToken ||
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.GOOGLE_CLIENT_SECRET
  ) {
    return conn.accessToken;
  }

  try {
    const check = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${conn.accessToken}` },
    });
    if (check.ok) return conn.accessToken;

    const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        refresh_token: conn.refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!refreshRes.ok) return conn.accessToken;
    const json = (await refreshRes.json()) as { access_token?: string };
    return json.access_token || conn.accessToken;
  } catch {
    return conn.accessToken;
  }
}
