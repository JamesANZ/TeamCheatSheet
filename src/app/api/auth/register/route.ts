/**
 * @title Account Registration API
 * @notice Registers a new user account with name, work email, password, and role in the organisation.
 */
import { NextResponse } from "next/server";
import {
  registerWorkUser,
  toPublicUserProfile,
} from "@/lib/neo4j/graph-repository";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
      department?: string;
      customRole?: string;
      jobTitle?: string;
      whatYouDo?: string;
    };

    const name = body.name?.trim() || "";
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";

    if (!name) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 },
      );
    }
    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Enter a valid work email address." },
        { status: 400 },
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 },
      );
    }

    const resolvedDepartment =
      body.department === "other"
        ? body.customRole?.trim() || ""
        : body.department?.trim() || "";

    if (!resolvedDepartment) {
      return NextResponse.json(
        {
          error:
            body.department === "other"
              ? "Please enter your role in the 'Other' field."
              : "Please select your role in the organisation.",
        },
        { status: 400 },
      );
    }

    const user = await registerWorkUser({
      email,
      password,
      name,
      department: resolvedDepartment,
      role: body.jobTitle?.trim() || resolvedDepartment,
      whatIOwn: body.whatYouDo?.trim() || "",
    });

    return NextResponse.json(
      { user: toPublicUserProfile(user) },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Could not create account.",
      },
      { status: 400 },
    );
  }
}
