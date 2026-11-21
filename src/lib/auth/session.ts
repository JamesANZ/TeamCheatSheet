/**
 * @title Server Session Resolver
 * @notice Resolves the signed-in TeamCheatSheet employee from NextAuth server sessions.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/options";
import { getUserByEmail, upsertWorkUser } from "@/lib/neo4j/graph-repository";
import { WorkUser } from "@/lib/types";

/**
 * @notice Returns the currently authenticated `WorkUser` or `null` if unauthenticated.
 * @return Resolved `WorkUser` record from the graph.
 */
export async function getCurrentWorkUser(): Promise<WorkUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;

  const existing = getUserByEmail(session.user.email);
  if (existing) return existing;

  return upsertWorkUser({
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    department: session.user.department,
  });
}
