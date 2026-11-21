import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/options";
import { getUserByEmail, upsertWorkUser } from "@/lib/neo4j/graph-repository";
import { WorkUser } from "@/lib/types";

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
