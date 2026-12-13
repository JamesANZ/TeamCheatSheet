/**
 * @title Sources the gap finder is allowed to read
 * @notice Uses the card creator's own connector tokens. Never a viewer's token.
 */
import type { CapabilityCard } from "@/lib/types";
import { refreshGoogleAccessTokenIfNeeded } from "@/lib/connectors/google-drive";
import { fetchNotionPagesByIds } from "@/lib/connectors/messaging-and-docs";
import type { UserStoredConnections } from "@/lib/types";
import {
  attachmentSources,
  cardSource,
  type SourceDocument,
} from "@/lib/cards/gap-finder";
import { normalizeGitHubTarget } from "@/lib/connectors/github-targets";

const DRIVE_DOC = "application/vnd.google-apps.document";
const DRIVE_FOLDER = "application/vnd.google-apps.folder";
const TEXT_EXT = /\.(md|markdown|txt|csv|json|yaml|yml|rst)$/i;

type FetchLike = typeof fetch;

function driveIdFrom(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /\/document\/d\/([a-zA-Z0-9_-]+)/,
    /\/folders\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1];
  }
  if (/^[a-zA-Z0-9_-]{20,}$/.test(text) && !text.includes("/")) return text;
  return null;
}

function notionIdFrom(value: string): string | null {
  const match = value.match(
    /([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i,
  );
  if (!match) return null;
  if (!/notion\.(so|site)|notion:\/\//i.test(value) && !value.includes("-")) {
    return null;
  }
  return match[1];
}

function githubRepoFrom(value: string): string | null {
  const normalized = normalizeGitHubTarget(value);
  if (!normalized) return null;
  const pieces = normalized.split("/").filter(Boolean);
  if (pieces.length < 2) return null;
  const full = `${pieces[0]}/${pieces[1]}`;
  if (!/^[\w.-]+\/[\w.-]+$/.test(full)) return null;
  return full;
}

function collectStrings(card: CapabilityCard): string[] {
  return [
    card.summary,
    card.tagline,
    card.outOfScope,
    ...(card.bookmarks || []).flatMap((item) => [
      item.target,
      item.label,
      item.note,
    ]),
    ...(card.toolConnectors || []).flatMap((item) => item.resources || []),
    ...(card.referenceDocs || []).map((item) => item.content),
  ].filter((item): item is string => Boolean(item));
}

export function linkedDriveFiles(
  card: CapabilityCard,
): Array<{ id: string; label: string }> {
  const found = new Map<string, string>();
  for (const bookmark of card.bookmarks || []) {
    const id = driveIdFrom(bookmark.target) || driveIdFrom(bookmark.note);
    if (id) found.set(id, bookmark.label || "Google Drive file");
  }
  for (const connector of card.toolConnectors || []) {
    if (connector.toolKey !== "google_drive" && connector.toolKey !== "sharepoint") {
      continue;
    }
    for (const resource of connector.resources || []) {
      const id = driveIdFrom(resource);
      if (id) found.set(id, connector.name || "Google Drive file");
    }
  }
  for (const value of collectStrings(card)) {
    const id = driveIdFrom(value);
    if (id && !found.has(id)) found.set(id, "Google Drive file");
  }
  return [...found.entries()].slice(0, 8).map(([id, label]) => ({ id, label }));
}

export function linkedGitHubRepos(card: CapabilityCard): string[] {
  const found = new Set<string>();
  for (const value of collectStrings(card)) {
    const repo = githubRepoFrom(value);
    if (repo) found.add(repo);
    for (const match of value.matchAll(
      /github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/gi,
    )) {
      const repoFromUrl = githubRepoFrom(match[1]);
      if (repoFromUrl) found.add(repoFromUrl);
    }
  }
  for (const connector of card.toolConnectors || []) {
    if (connector.toolKey !== "github") continue;
    for (const resource of connector.resources || []) {
      const repo = githubRepoFrom(resource);
      if (repo) found.add(repo);
    }
  }
  return [...found].slice(0, 6);
}

export function linkedNotionPages(card: CapabilityCard): string[] {
  const found = new Set<string>();
  for (const value of collectStrings(card)) {
    const id = notionIdFrom(value);
    if (id) found.add(id);
  }
  return [...found].slice(0, 4);
}

function ghHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "TeamCheatSheet-Skill-Cards",
  };
  if (token?.trim()) headers.Authorization = `Bearer ${token.trim()}`;
  return headers;
}

interface GitHubContent {
  name?: string;
  path?: string;
  type?: string;
  content?: string;
  encoding?: string;
  html_url?: string;
  download_url?: string;
  sha?: string;
}

function decodeContent(item: GitHubContent): string {
  if (!item.content || item.encoding !== "base64") return "";
  return Buffer.from(item.content.replace(/\n/g, ""), "base64").toString("utf8");
}

/**
 * @notice README, docs, and key config for one repo, using the creator's token when the repo is private.
 */
export async function readGitHubRepoSnapshot(input: {
  fullName: string;
  token?: string;
  fetchImpl?: FetchLike;
}): Promise<SourceDocument> {
  const fetchImpl = input.fetchImpl || fetch;
  const headers = ghHeaders(input.token);
  const fullName = input.fullName;
  const url = `https://github.com/${fullName}`;
  const base: SourceDocument = {
    id: `github:${fullName}`,
    kind: "github",
    key: fullName,
    label: `${fullName} README and docs`,
    url,
    text: "",
    restricted: true,
    readable: false,
  };

  try {
    const repoRes = await fetchImpl(`https://api.github.com/repos/${fullName}`, {
      headers,
      cache: "no-store",
    });
    if (!repoRes.ok) {
      return {
        ...base,
        text: `Could not open ${fullName} (${repoRes.status}).`,
      };
    }
    const repo = (await repoRes.json()) as {
      private?: boolean;
      pushed_at?: string;
      html_url?: string;
      description?: string;
    };
    const rootRes = await fetchImpl(
      `https://api.github.com/repos/${fullName}/contents`,
      { headers, cache: "no-store" },
    );
    const root = rootRes.ok
      ? ((await rootRes.json()) as GitHubContent[])
      : [];
    const names = new Set(
      (Array.isArray(root) ? root : []).map((item) => item.name || ""),
    );
    const wanted = ["README.md", "readme.md", "package.json", "vercel.json", "wrangler.toml"]
      .filter((name) => names.has(name));
    const docsDir = (Array.isArray(root) ? root : []).find(
      (item) => item.type === "dir" && (item.name === "docs" || item.name === "doc"),
    );

    const chunks: string[] = [];
    if (repo.description) chunks.push(`Description: ${repo.description}`);
    chunks.push(
      `Top level: ${(Array.isArray(root) ? root : [])
        .slice(0, 24)
        .map((item) => item.name)
        .filter(Boolean)
        .join(", ")}`,
    );

    for (const name of wanted) {
      const fileRes = await fetchImpl(
        `https://api.github.com/repos/${fullName}/contents/${encodeURIComponent(name)}`,
        { headers, cache: "no-store" },
      );
      if (!fileRes.ok) continue;
      const file = (await fileRes.json()) as GitHubContent;
      const text = decodeContent(file).slice(0, 3500);
      if (text) chunks.push(`# ${name}\n${text}`);
    }

    if (docsDir?.path) {
      const docsRes = await fetchImpl(
        `https://api.github.com/repos/${fullName}/contents/${docsDir.path}`,
        { headers, cache: "no-store" },
      );
      if (docsRes.ok) {
        const docs = (await docsRes.json()) as GitHubContent[];
        const files = (Array.isArray(docs) ? docs : [])
          .filter((item) => item.type === "file" && /\.(md|markdown|txt)$/i.test(item.name || ""))
          .slice(0, 3);
        for (const file of files) {
          if (!file.path) continue;
          const fileRes = await fetchImpl(
            `https://api.github.com/repos/${fullName}/contents/${file.path}`,
            { headers, cache: "no-store" },
          );
          if (!fileRes.ok) continue;
          const body = decodeContent((await fileRes.json()) as GitHubContent).slice(0, 2000);
          if (body) chunks.push(`# ${file.path}\n${body}`);
        }
      }
    }

    const text = chunks.join("\n\n").trim();
    return {
      ...base,
      url: repo.html_url || url,
      modifiedAt: repo.pushed_at,
      restricted: Boolean(repo.private),
      readable: Boolean(text),
      text: text || "The repository has no README or docs text to review.",
    };
  } catch (error) {
    return {
      ...base,
      text: error instanceof Error ? error.message : "Could not read the repository.",
    };
  }
}

function driveHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token.trim()}` };
}

/**
 * @notice One Drive file or the text files directly inside a folder.
 */
export async function readDriveSnapshot(input: {
  fileId: string;
  label?: string;
  token: string;
  fetchImpl?: FetchLike;
}): Promise<SourceDocument[]> {
  const fetchImpl = input.fetchImpl || fetch;
  const headers = driveHeaders(input.token);
  const fail = (message: string): SourceDocument => ({
    id: `google_drive:${input.fileId}`,
    kind: "google_drive",
    key: input.fileId,
    label: input.label || "Google Drive file",
    text: message,
    restricted: true,
    readable: false,
  });

  try {
    const metaRes = await fetchImpl(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}?fields=id,name,mimeType,webViewLink,modifiedTime&supportsAllDrives=true`,
      { headers, cache: "no-store" },
    );
    if (!metaRes.ok) return [fail(`Could not open the Drive file (${metaRes.status}).`)];
    const meta = (await metaRes.json()) as {
      id?: string;
      name?: string;
      mimeType?: string;
      webViewLink?: string;
      modifiedTime?: string;
    };
    if (meta.mimeType === DRIVE_FOLDER) {
      const params = new URLSearchParams({
        pageSize: "12",
        fields: "files(id,name,mimeType)",
        q: `'${(meta.id || input.fileId).replace(/'/g, "\\'")}' in parents and trashed = false`,
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      const listRes = await fetchImpl(
        `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
        { headers, cache: "no-store" },
      );
      if (!listRes.ok) return [fail(`Could not list the folder "${meta.name || "folder"}".`)];
      const listed = (await listRes.json()) as {
        files?: Array<{ id?: string; name?: string; mimeType?: string }>;
      };
      const docs: SourceDocument[] = [];
      for (const child of (listed.files || []).slice(0, 6)) {
        if (!child.id || child.mimeType === DRIVE_FOLDER) continue;
        const nested = await readDriveSnapshot({
          fileId: child.id,
          label: child.name,
          token: input.token,
          fetchImpl,
        });
        docs.push(...nested);
      }
      return docs.length > 0
        ? docs
        : [fail(`The folder "${meta.name || "folder"}" has no text files to review.`)];
    }

    const name = meta.name || input.label || "Google Drive file";
    const mime = meta.mimeType || "";
    const readable =
      mime === DRIVE_DOC || mime.startsWith("text/") || TEXT_EXT.test(name);
    if (!readable) {
      return [
        {
          id: `google_drive:${meta.id || input.fileId}`,
          kind: "google_drive",
          key: meta.id || input.fileId,
          label: name,
          url: meta.webViewLink,
          text: `${name} is not a text document this review can read.`,
          modifiedAt: meta.modifiedTime,
          restricted: true,
          readable: false,
        },
      ];
    }
    const textRes =
      mime === DRIVE_DOC
        ? await fetchImpl(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}/export?mimeType=text/plain`,
            { headers, cache: "no-store" },
          )
        : await fetchImpl(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}?alt=media&supportsAllDrives=true`,
            { headers, cache: "no-store" },
          );
    if (!textRes.ok) return [fail(`Could not read "${name}".`)];
    const text = (await textRes.text()).trim().slice(0, 6000);
    return [
      {
        id: `google_drive:${meta.id || input.fileId}`,
        kind: "google_drive",
        key: meta.id || input.fileId,
        label: name,
        url: meta.webViewLink,
        text,
        modifiedAt: meta.modifiedTime,
        restricted: true,
        readable: Boolean(text),
      },
    ];
  } catch (error) {
    return [
      fail(error instanceof Error ? error.message : "Could not read Google Drive."),
    ];
  }
}

export async function collectCreatorSources(input: {
  card: CapabilityCard;
  connections?: UserStoredConnections;
  fetchImpl?: FetchLike;
}): Promise<SourceDocument[]> {
  const sources: SourceDocument[] = [
    cardSource(input.card),
    ...attachmentSources(input.card),
  ];
  const githubToken = input.connections?.github?.accessToken;
  for (const repo of linkedGitHubRepos(input.card)) {
    sources.push(
      await readGitHubRepoSnapshot({
        fullName: repo,
        token: githubToken,
        fetchImpl: input.fetchImpl,
      }),
    );
  }
  if (linkedGitHubRepos(input.card).length > 0 && !githubToken) {
    for (const source of sources) {
      if (source.kind === "github" && !source.readable) {
        source.text = "GitHub is linked on the card, but the creator has no GitHub connection to read private repositories.";
      }
    }
  }

  const drive = input.connections?.google_drive;
  if (drive?.accessToken) {
    const token = await refreshGoogleAccessTokenIfNeeded(drive);
    for (const file of linkedDriveFiles(input.card)) {
      const docs = await readDriveSnapshot({
        fileId: file.id,
        label: file.label,
        token,
        fetchImpl: input.fetchImpl,
      });
      sources.push(...docs);
    }
  } else {
    for (const file of linkedDriveFiles(input.card)) {
      sources.push({
        id: `google_drive:${file.id}`,
        kind: "google_drive",
        key: file.id,
        label: file.label,
        text: "Google Drive is linked on the card, but the creator has no Drive connection.",
        restricted: true,
        readable: false,
      });
    }
  }

  const notionToken = input.connections?.notion?.accessToken;
  const notionIds = linkedNotionPages(input.card);
  if (notionToken && notionIds.length > 0) {
    const notion = await fetchNotionPagesByIds(notionToken, notionIds);
    if (notion.pages.length === 0) {
      sources.push({
        id: `notion:${notionIds[0]}`,
        kind: "notion",
        key: notionIds[0],
        label: "Notion",
        text: notion.failures[0] || "Could not read the linked Notion page.",
        restricted: true,
        readable: false,
      });
    }
    for (const page of notion.pages) {
      sources.push({
        id: `notion:${page.id}`,
        kind: "notion",
        key: page.id,
        label: page.title || "Notion page",
        url: page.url,
        text: page.text.slice(0, 6000),
        restricted: true,
        readable: Boolean(page.text.trim()),
      });
    }
  }

  return sources;
}

export async function registerDriveChangeChannel(input: {
  token: string;
  fileId: string;
  channelId: string;
  address: string;
  channelToken: string;
  fetchImpl?: FetchLike;
}): Promise<{ id: string; resourceId?: string; expiration?: string } | null> {
  const fetchImpl = input.fetchImpl || fetch;
  try {
    const res = await fetchImpl(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}/watch`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.token.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: input.channelId,
          type: "web_hook",
          address: input.address,
          token: input.channelToken,
          expiration: Date.now() + 24 * 60 * 60 * 1000,
        }),
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      id?: string;
      resourceId?: string;
      expiration?: string;
    };
    return {
      id: body.id || input.channelId,
      resourceId: body.resourceId,
      expiration: body.expiration,
    };
  } catch {
    return null;
  }
}
