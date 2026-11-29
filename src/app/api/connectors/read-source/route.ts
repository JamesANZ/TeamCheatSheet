/**
 * @title Read a connected workplace source
 * @notice Lists pages, channels, or files already linked on the signed-in account
 * so onboarding can ask follow-up context questions.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { listGoogleDriveFiles } from "@/lib/connectors/google-drive";
import {
  fetchNotionWorkspaceDocs,
  listSlackChannels,
} from "@/lib/connectors/messaging-and-docs";
import { ConnectionProviderKey } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as { provider?: ConnectionProviderKey };
  const provider = body.provider;

  try {
    if (provider === "notion") {
      const token = user.connections?.notion?.accessToken;
      if (!token) {
        return NextResponse.json(
          { error: "Connect Notion before reading pages." },
          { status: 400 },
        );
      }
      const notion = await fetchNotionWorkspaceDocs(token);
      if (notion.error) {
        return NextResponse.json({ error: notion.error }, { status: 400 });
      }
      const resources = notion.bookmarks.map((b) => ({
        label: b.label,
        target: b.target,
      }));
      return NextResponse.json({
        resources,
        summary: notion.rawText.slice(0, 4000),
      });
    }

    if (provider === "slack") {
      const token = user.connections?.slack?.accessToken;
      if (!token) {
        return NextResponse.json(
          { error: "Connect Slack before reading channels." },
          { status: 400 },
        );
      }
      const slack = await listSlackChannels(token);
      if (!slack.valid) {
        return NextResponse.json(
          { error: slack.error || "Could not read Slack channels." },
          { status: 400 },
        );
      }
      const resources = (slack.channels || []).slice(0, 20).map((c) => ({
        label: c.name.startsWith("#") ? c.name : `#${c.name}`,
        target: c.id,
      }));
      return NextResponse.json({
        resources,
        summary: resources.map((r) => r.label).join(", "),
      });
    }

    if (provider === "google_drive") {
      const token = user.connections?.google_drive?.accessToken;
      if (!token) {
        return NextResponse.json(
          { error: "Connect Google Drive before reading files." },
          { status: 400 },
        );
      }
      const files = await listGoogleDriveFiles(token);
      const resources = files.map((f) => ({
        label: f.name,
        target: f.webViewLink || f.id,
      }));
      return NextResponse.json({
        resources,
        summary: resources.map((r) => r.label).join(", "),
      });
    }

    return NextResponse.json(
      { error: "This source is read from its own connector." },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Could not read source.",
      },
      { status: 500 },
    );
  }
}
