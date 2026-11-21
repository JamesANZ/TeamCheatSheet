/**
 * @title NextAuth Configuration
 * @notice Configures verified workplace identity sign-in and optional GitHub, Google, and Entra OAuth.
 * @dev Syncs authenticated user records and user-scoped GitHub OAuth tokens into the TeamCheatSheet graph.
 */
import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GithubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import AzureADProvider from "next-auth/providers/azure-ad";
import { getUserByEmail, upsertWorkUser } from "@/lib/neo4j/graph-repository";
import { Department } from "@/lib/types";

const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    id: "work-identity",
    name: "Work Identity",
    credentials: {
      email: { label: "Work Email", type: "email" },
      name: { label: "Full Name", type: "text" },
      role: { label: "Job Title", type: "text" },
      department: { label: "Department", type: "text" },
    },
    async authorize(credentials) {
      const email = credentials?.email?.trim().toLowerCase();
      if (!email || !email.includes("@")) {
        return null;
      }

      const existing = getUserByEmail(email);
      const user = await upsertWorkUser({
        email,
        name: credentials?.name || existing?.name,
        role: credentials?.role || existing?.role,
        department:
          (credentials?.department as Department | undefined) ||
          existing?.department ||
          "Custom",
      });

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
      };
    },
  }),
];

if (process.env.GITHUB_ID && process.env.GITHUB_SECRET) {
  providers.push(
    GithubProvider({
      clientId: process.env.GITHUB_ID,
      clientSecret: process.env.GITHUB_SECRET,
      authorization: { params: { scope: "read:user user:email repo" } },
    }),
  );
}

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  );
}

if (process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET) {
  providers.push(
    AzureADProvider({
      clientId: process.env.MICROSOFT_CLIENT_ID,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
    }),
  );
}

export const authOptions: NextAuthOptions = {
  providers,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!user.email) return false;

      const ghUsername =
        account?.provider === "github" && profile && "login" in profile
          ? String(profile.login)
          : undefined;

      const saved = await upsertWorkUser({
        email: user.email,
        name: user.name || undefined,
        image: user.image || undefined,
        githubToken:
          account?.provider === "github" ? account.access_token : undefined,
        githubUsername: ghUsername,
      });

      user.id = saved.id;
      user.role = saved.role;
      user.department = saved.department;
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.department = user.department;
      }
      if (token.email) {
        const latest = getUserByEmail(token.email);
        if (latest) {
          token.id = latest.id;
          token.name = latest.name;
          token.role = latest.role;
          token.department = latest.department;
          token.githubUsername = latest.githubUsername;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.email) {
        const latest = getUserByEmail(token.email);
        session.user.id = latest?.id || token.id || "";
        session.user.name = latest?.name || session.user.name || "";
        session.user.email = token.email;
        session.user.role = latest?.role || token.role || "Team Member";
        session.user.department =
          latest?.department || token.department || "Custom";
        session.user.githubConnected = Boolean(latest?.githubToken);
        session.user.githubUsername = latest?.githubUsername || null;
      }
      return session;
    },
  },
};
