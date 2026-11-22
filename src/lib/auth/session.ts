/**
 * @title Server Session Resolver
 * @notice Resolves the signed-in TeamCheatSheet user from NextAuth server sessions without auto-creating phantom users.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/options";
import { getUserByEmail } from "@/lib/neo4j/graph-repository";
import { WorkUser } from "@/lib/types";

export async function getCurrentWorkUser(): Promise<WorkUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;

  const existing = getUserByEmail(session.user.email);
  return existing || null;
}
