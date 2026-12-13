/**
 * @title Server Session Resolver
 * @notice Resolves the signed-in TeamCheatSheet user across serverless instances using Neo4j hydration and verified NextAuth JWT fallback.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/options";
import {
  ensureGraphHydrated,
  getUserByEmail,
  getUserById,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";
import { onboardingStepFromRecord } from "@/lib/state/machines";
import { WorkUser } from "@/lib/types";

export async function getCurrentWorkUser(): Promise<WorkUser | null> {
  await ensureGraphHydrated();
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !session?.user?.id) return null;

  const existing =
    getUserById(session.user.id) || getUserByEmail(session.user.email);
  if (existing) return existing;

  return upsertWorkUser({
    id: session.user.id,
    email: session.user.email,
    workEmail: session.user.workEmail || undefined,
    name: session.user.name || undefined,
    role: session.user.role || undefined,
    department: session.user.department || undefined,
    onboardingStep: session.user.onboardingCompleted
      ? onboardingStepFromRecord({
          onboardingCompleted: true,
          name: session.user.name,
          role: session.user.role,
          activeOrgId: session.user.activeOrgId,
        })
      : "account",
    activeOrgId: session.user.activeOrgId || undefined,
    githubUsername: session.user.githubUsername || undefined,
    githubOrgs: session.user.githubOrgs,
  });
}
