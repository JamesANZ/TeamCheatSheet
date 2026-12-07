/**
 * @title Likely-source suggestions for the guided intake
 * @notice Returns a short ranked list from connected GitHub and Drive. It does not dump a file browser.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { listAccessibleGitHubRepos } from "@/lib/connectors/github";
import {
  listGoogleDriveFiles,
  refreshGoogleAccessTokenIfNeeded,
} from "@/lib/connectors/google-drive";
import { getGithubAccessToken } from "@/lib/neo4j/graph-repository";
import {
  type GuidedDepartmentId,
  type IntakeTopic,
  type SourceCandidate,
  rankLikelySources,
} from "@/lib/onboarding/guided-intake";

export const maxDuration = 30;

const DEPARTMENTS = new Set<GuidedDepartmentId>([
  "Engineering",
  "Legal",
  "Business Development",
  "Accounting & Finance",
  "Product & Design",
  "Marketing",
  "Operations",
  "Executive",
  "Custom",
]);

const TOPICS = new Set<IntakeTopic>([
  "job",
  "ownership",
  "contacts",
  "dependents",
  "systems",
]);

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    departmentId?: GuidedDepartmentId;
    departmentLabel?: string;
    topic?: IntakeTopic;
    answer?: string;
    redirectQuery?: string;
  };

  const departmentId = body.departmentId;
  const topic = body.topic;
  if (!departmentId || !DEPARTMENTS.has(departmentId) || !topic || !TOPICS.has(topic)) {
    return NextResponse.json(
      { error: "Department and topic are required." },
      { status: 400 },
    );
  }

  const notices: string[] = [];
  const candidates: SourceCandidate[] = [];
  const githubToken = getGithubAccessToken(user);
  const driveConn = user.connections?.google_drive;

  if (githubToken) {
    try {
      const listed = await listAccessibleGitHubRepos(githubToken, {
        maxPages: 2,
      });
      for (const repo of listed.repos) {
        candidates.push({
          id: `github:${repo.fullName}`,
          provider: "github",
          label: repo.fullName,
          target: repo.fullName,
          detail: repo.description,
        });
      }
    } catch (err) {
      notices.push(
        err instanceof Error
          ? err.message
          : "GitHub is connected, but the repository list failed.",
      );
    }
  }

  if (driveConn?.accessToken) {
    try {
      const token = await refreshGoogleAccessTokenIfNeeded(driveConn);
      const files = await listGoogleDriveFiles(
        token,
        body.redirectQuery?.trim() || undefined,
      );
      for (const file of files) {
        if (file.mimeType === "application/vnd.google-apps.folder") continue;
        candidates.push({
          id: `google_drive:${file.id}`,
          provider: "google_drive",
          label: file.name,
          target: file.webViewLink || file.id,
          detail: file.mimeType,
        });
      }
    } catch (err) {
      notices.push(
        err instanceof Error
          ? err.message
          : "Google Drive is connected, but the file list failed.",
      );
    }
  }

  const suggestions = rankLikelySources({
    departmentId,
    departmentLabel: body.departmentLabel?.trim() || departmentId,
    topic,
    answer: body.answer || "",
    redirectQuery: body.redirectQuery,
    candidates,
  });

  return NextResponse.json({
    suggestions,
    connections: {
      github: Boolean(githubToken),
      google_drive: Boolean(driveConn?.accessToken),
    },
    notices,
  });
}
