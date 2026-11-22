/**
 * @title NextAuth Configuration
 * @notice Configures verified email + password sign-in and invalidates any stale tokens for non-existent users.
 */
import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GithubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import AzureADProvider from "next-auth/providers/azure-ad";
import {
  authenticateWorkUser,
  getUserByEmail,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";

const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    id: "credentials",
    name: "Email & Password",
    credentials: {
      email: { label: "Work Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = credentials?.email?.trim().toLowerCase();
      const password = credentials?.password || "";
      if (!email || !password) {
        return null;
      }

      const user = authenticateWorkUser(email, password);
      if (!user) {
        return null;
      }

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        onboardingCompleted: Boolean(user.onboardingCompleted),
        activeOrgId: user.activeOrgId || null,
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

      if (account?.provider === "credentials") {
        return true;
      }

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
      user.onboardingCompleted = Boolean(saved.onboardingCompleted);
      user.activeOrgId = saved.activeOrgId || null;
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.department = user.department;
        token.onboardingCompleted = Boolean(user.onboardingCompleted);
        token.activeOrgId = user.activeOrgId || null;
      }
      if (token.email) {
        const latest = getUserByEmail(token.email);
        if (!latest) {
          // Stale JWT cookie from a removed account — wipe identity fields
          delete token.id;
          delete token.email;
          delete token.name;
          delete token.role;
          delete token.department;
          return {};
        }
        token.id = latest.id;
        token.name = latest.name;
        token.role = latest.role;
        token.department = latest.department;
        token.onboardingCompleted = Boolean(latest.onboardingCompleted);
        token.activeOrgId = latest.activeOrgId || null;
        token.githubUsername = latest.githubUsername;
      }
      return token;
    },
    async session({ session, token }) {
      if (!token.email || !token.id) {
        session.user = {
          id: "",
          name: "",
          email: "",
          role: "",
          department: "Operations",
          onboardingCompleted: false,
          activeOrgId: null,
        };
        return session;
      }

      const latest = getUserByEmail(token.email);
      if (!latest) {
        session.user = {
          id: "",
          name: "",
          email: "",
          role: "",
          department: "Operations",
          onboardingCompleted: false,
          activeOrgId: null,
        };
        return session;
      }

      session.user.id = latest.id;
      session.user.name = latest.name;
      session.user.email = latest.email;
      session.user.role = latest.role || "Team Member";
      session.user.department = latest.department || "Operations";
      session.user.onboardingCompleted = Boolean(latest.onboardingCompleted);
      session.user.activeOrgId = latest.activeOrgId || null;
      session.user.githubConnected = Boolean(latest.githubToken);
      session.user.githubUsername = latest.githubUsername || null;
      return session;
    },
  },
};
