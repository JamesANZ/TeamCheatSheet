/**
 * @title Skill Card Interview Prepare API
 * @notice Scans the creator's selected GitHub, Drive, Slack, and Notion sources before the interview starts.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { prepareInterviewFromSources } from "@/lib/connectors/interview-prepare";
import { refreshGoogleAccessTokenIfNeeded } from "@/lib/connectors/google-drive";
import { getGithubAccessToken } from "@/lib/neo4j/graph-repository";

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    githubRepos?: string[];
    driveFiles?: Array<{ id?: string; name?: string }>;
    slackChannels?: Array<{ id?: string; name?: string }>;
    notionPages?: Array<{ id?: string; title?: string }>;
    department?: string;
  };

  const githubRepos = (body.githubRepos || [])
    .map((repo) => repo.trim())
    .filter(Boolean);
  const driveFiles = (body.driveFiles || [])
    .map((file) => ({
      id: String(file.id || "").trim(),
      name: String(file.name || "").trim(),
    }))
    .filter((file) => file.id);
  const slackChannels = (body.slackChannels || [])
    .map((channel) => ({
      id: String(channel.id || "").trim(),
      name: String(channel.name || "").trim(),
    }))
    .filter((channel) => channel.id);
  const notionPages = (body.notionPages || [])
    .map((page) => ({
      id: String(page.id || "").trim(),
      title: String(page.title || "").trim(),
    }))
    .filter((page) => page.id);

  if (
    githubRepos.length +
      driveFiles.length +
      slackChannels.length +
      notionPages.length ===
    0
  ) {
    return NextResponse.json(
      { error: "Pick at least one repo, file, channel, or page." },
      { status: 400 },
    );
  }

  const driveConn = user.connections?.google_drive;
  const driveToken = driveConn
    ? await refreshGoogleAccessTokenIfNeeded(driveConn)
    : "";

  const prepared = await prepareInterviewFromSources({
    githubRepos,
    driveFiles,
    slackChannels,
    notionPages,
    githubToken: getGithubAccessToken(user),
    driveToken,
    slackToken: user.connections?.slack?.accessToken || "",
    notionToken: user.connections?.notion?.accessToken || "",
    creatorName: user.name,
    role: user.role,
    department: body.department || user.department || "Engineering",
  });

  return NextResponse.json(prepared);
}
