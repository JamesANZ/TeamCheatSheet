/**
 * @title Organization Custom Teams API
 * @notice Creates, updates, and deletes custom teams and team memberships inside an Organization.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  createTeam,
  deleteTeam,
  updateTeam,
} from "@/lib/neo4j/graph-repository";
import { ToolKey } from "@/lib/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  try {
    const body = (await req.json()) as {
      name: string;
      description?: string;
      defaultTools?: ToolKey[];
      memberUserIds?: string[];
      leadUserId?: string;
    };

    const team = await createTeam({
      orgId,
      actor: user,
      name: body.name,
      description: body.description,
      defaultTools: body.defaultTools,
      memberUserIds: body.memberUserIds,
      leadUserId: body.leadUserId,
    });

    return NextResponse.json({ team }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create team." },
      { status: 400 },
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  try {
    const body = (await req.json()) as {
      teamId: string;
      name?: string;
      description?: string;
      defaultTools?: ToolKey[];
      memberUserIds?: string[];
      leadUserId?: string;
    };

    if (!body.teamId) {
      return NextResponse.json(
        { error: "teamId is required." },
        { status: 400 },
      );
    }

    const team = await updateTeam({
      orgId,
      teamId: body.teamId,
      actor: user,
      name: body.name,
      description: body.description,
      defaultTools: body.defaultTools,
      memberUserIds: body.memberUserIds,
      leadUserId: body.leadUserId,
    });

    return NextResponse.json({ team });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update team." },
      { status: 403 },
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  const { searchParams } = new URL(req.url);
  const teamId = searchParams.get("teamId");
  if (!teamId) {
    return NextResponse.json(
      { error: "teamId query param is required." },
      { status: 400 },
    );
  }

  try {
    await deleteTeam({ orgId, teamId, actor: user });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not delete team." },
      { status: 403 },
    );
  }
}
