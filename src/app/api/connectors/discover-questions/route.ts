/**
 * @title Typical Coworker Questions & Docs Discovery API
 * @notice Connects to Slack or Notion (or analyzes pasted Slack/Teams/Doc threads) to show what people typically ask you.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  analyzeTypicalQuestionsAndContext,
  fetchNotionWorkspaceDocs,
  fetchSlackChannelMessages,
  listSlackChannels,
} from "@/lib/connectors/messaging-and-docs";

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action:
        | "slack-list-channels"
        | "slack-analyze"
        | "notion-analyze"
        | "paste-analyze";
      token?: string;
      channelIds?: string[];
      searchQuery?: string;
      pastedText?: string;
      sourceName?: string;
    };

    const userRoleContext = `${user.name} (${user.role}, ${user.department})`;

    if (body.action === "slack-list-channels") {
      if (!body.token?.trim()) {
        return NextResponse.json(
          { error: "Enter a Slack token." },
          { status: 400 },
        );
      }
      const res = await listSlackChannels(body.token);
      if (!res.valid) {
        return NextResponse.json(
          { error: res.error || "Invalid Slack token." },
          { status: 400 },
        );
      }
      return NextResponse.json(res);
    }

    if (body.action === "slack-analyze") {
      if (!body.token?.trim() || !body.channelIds?.length) {
        return NextResponse.json(
          { error: "Select at least one Slack channel to scan." },
          { status: 400 },
        );
      }
      const rawMessages = await fetchSlackChannelMessages(
        body.token,
        body.channelIds,
      );
      if (!rawMessages.trim()) {
        return NextResponse.json(
          {
            error:
              "No recent messages found in the selected Slack channels. Check that your token is in those channels.",
          },
          { status: 400 },
        );
      }
      const result = await analyzeTypicalQuestionsAndContext({
        rawSampleText: rawMessages,
        sourceLabel: "Slack Channels",
        userRoleContext,
      });
      return NextResponse.json(result);
    }

    if (body.action === "notion-analyze") {
      if (!body.token?.trim()) {
        return NextResponse.json(
          { error: "Enter your Notion integration token." },
          { status: 400 },
        );
      }
      const notionData = await fetchNotionWorkspaceDocs(
        body.token,
        body.searchQuery,
      );
      if (notionData.error) {
        return NextResponse.json({ error: notionData.error }, { status: 400 });
      }
      if (!notionData.rawText.trim()) {
        return NextResponse.json(
          {
            error:
              "No shared Notion pages found. Share your Notion pages with your integration first.",
          },
          { status: 400 },
        );
      }
      const result = await analyzeTypicalQuestionsAndContext({
        rawSampleText: notionData.rawText,
        sourceLabel: "Notion Docs",
        userRoleContext,
        seedBookmarks: notionData.bookmarks,
      });
      return NextResponse.json(result);
    }

    if (body.action === "paste-analyze") {
      if (!body.pastedText?.trim()) {
        return NextResponse.json(
          {
            error:
              "Paste a few Slack/Teams messages, emails, or doc notes first.",
          },
          { status: 400 },
        );
      }
      const result = await analyzeTypicalQuestionsAndContext({
        rawSampleText: body.pastedText,
        sourceLabel: body.sourceName || "Slack / Teams / Docs",
        userRoleContext,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not analyze messages or docs.",
      },
      { status: 500 },
    );
  }
}
