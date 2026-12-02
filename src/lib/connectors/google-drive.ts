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
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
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

const DRIVE_FOLDER = "application/vnd.google-apps.folder";
const DRIVE_DOC = "application/vnd.google-apps.document";
const DRIVE_TEXT_EXT = /\.(md|markdown|txt|csv|json|yaml|yml|rst)$/i;

function driveAuthHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken.trim()}` };
}

function isReadableDriveText(name: string, mimeType: string): boolean {
  if (mimeType === DRIVE_DOC) return true;
  if (mimeType.startsWith("text/")) return true;
  if (
    mimeType === "application/json" ||
    mimeType === "application/xml" ||
    mimeType === "application/x-yaml"
  ) {
    return true;
  }
  return DRIVE_TEXT_EXT.test(name);
}

/**
 * @notice Reads plain text from the Drive files the creator picked. Folders expand one level. Skips slides, sheets, images, and other binaries.
 */
export async function readSelectedGoogleDriveFiles(
  accessToken: string,
  fileIds: string[],
): Promise<{ excerpts: string[]; failures: string[]; skipped: string[] }> {
  const excerpts: string[] = [];
  const failures: string[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  const queue = fileIds
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 8);
  let readCount = 0;

  while (queue.length > 0 && readCount < 8) {
    const id = queue.shift();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType&supportsAllDrives=true`,
        { headers: driveAuthHeaders(accessToken), cache: "no-store" },
      );
      if (!metaRes.ok) {
        failures.push(
          `Could not open a Google Drive item (${metaRes.status}).`,
        );
        continue;
      }
      const meta = (await metaRes.json()) as {
        id?: string;
        name?: string;
        mimeType?: string;
      };
      const name = meta.name || "Untitled";
      const mimeType = meta.mimeType || "";

      if (mimeType === DRIVE_FOLDER) {
        const params = new URLSearchParams({
          pageSize: "20",
          fields: "files(id, name, mimeType)",
          q: `'${(meta.id || id).replace(/'/g, "\\'")}' in parents and trashed = false`,
          supportsAllDrives: "true",
          includeItemsFromAllDrives: "true",
        });
        const listRes = await fetch(
          `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
          { headers: driveAuthHeaders(accessToken), cache: "no-store" },
        );
        if (!listRes.ok) {
          failures.push(`Could not list the folder "${name}".`);
          continue;
        }
        const listed = (await listRes.json()) as {
          files?: Array<{ id?: string; name?: string; mimeType?: string }>;
        };
        for (const child of listed.files || []) {
          if (!child.id || child.mimeType === DRIVE_FOLDER) continue;
          if (!isReadableDriveText(child.name || "", child.mimeType || "")) {
            if (child.name) skipped.push(child.name);
            continue;
          }
          queue.push(child.id);
        }
        continue;
      }

      if (!isReadableDriveText(name, mimeType)) {
        skipped.push(name);
        continue;
      }

      const textRes =
        mimeType === DRIVE_DOC
          ? await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=text/plain`,
              { headers: driveAuthHeaders(accessToken), cache: "no-store" },
            )
          : await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`,
              { headers: driveAuthHeaders(accessToken), cache: "no-store" },
            );
      if (!textRes.ok) {
        failures.push(`Could not read "${name}".`);
        continue;
      }
      const text = (await textRes.text()).trim().slice(0, 2000);
      if (!text) {
        skipped.push(name);
        continue;
      }
      readCount += 1;
      excerpts.push(`Google Drive "${name}":\n${text}`);
    } catch {
      failures.push("Could not read one of the selected Google Drive items.");
    }
  }

  return { excerpts, failures, skipped };
}
