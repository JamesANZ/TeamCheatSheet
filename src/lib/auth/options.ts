/**
 * @title NextAuth Configuration
 * @notice Configures Google, GitHub, Microsoft, and Email + Password sign-in/sign-up with cross-instance session resilience and GitHub org discovery.
 */
import { cookies } from "next/headers";
import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GithubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import AzureADProvider from "next-auth/providers/azure-ad";
import {
  fetchVerifiedGitHubEmails,
  listUserGitHubOrgs,
} from "@/lib/connectors/github";
import {
  authenticateWorkUser,
  ensureGraphHydrated,
  getUserByEmail,
  getUserById,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";

function isRealAccountTokenId(id?: string): boolean {
  return typeof id === "string" && /^user-[0-9a-f]{8}$/i.test(id);
}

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

      await ensureGraphHydrated();
      const user = authenticateWorkUser(email, password);
      if (!user) {
        return null;
      }

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        workEmail: user.workEmail,
        verifiedEmails: user.verifiedEmails,
        role: user.role,
        department: user.department,
        onboardingCompleted: Boolean(user.onboardingCompleted),
        activeOrgId: user.activeOrgId || null,
        githubToken: user.connections?.github?.accessToken || user.githubToken,
        githubUsername:
          user.connections?.github?.username || user.githubUsername,
        githubOrgs: user.connections?.github?.orgs || user.githubOrgs,
      };
    },
  }),
];

if (process.env.GITHUB_ID && process.env.GITHUB_SECRET) {
  providers.push(
    GithubProvider({
      clientId: process.env.GITHUB_ID,
      clientSecret: process.env.GITHUB_SECRET,
      authorization: {
        params: { scope: "read:user read:org user:email repo" },
      },
    }),
  );
}

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          prompt: "select_account",
        },
      },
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
    error: "/login",
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "credentials") {
        return Boolean(user.email);
      }

      await ensureGraphHydrated();

      let signupDepartment: string | undefined;
      let signupRole: string | undefined;
      let signupWhatYouDo: string | undefined;
      try {
        const cookieStore = await cookies();
        const rawPref = cookieStore.get("tcs_signup_pref")?.value;
        if (rawPref) {
          const parsed = JSON.parse(decodeURIComponent(rawPref)) as {
            department?: string;
            jobTitle?: string;
            whatYouDo?: string;
          };
          if (parsed.department?.trim()) {
            signupDepartment = parsed.department.trim();
          }
          if (parsed.jobTitle?.trim()) {
            signupRole = parsed.jobTitle.trim();
          } else if (signupDepartment) {
            signupRole = signupDepartment;
          }
          if (parsed.whatYouDo?.trim()) {
            signupWhatYouDo = parsed.whatYouDo.trim();
          }
        }
      } catch {
        // Ignore missing request cookie context
      }

      const ghUsername =
        account?.provider === "github" && profile && "login" in profile
          ? String(profile.login)
          : undefined;

      let ghOrgs: string[] | undefined;
      let verifiedEmails: string[] | undefined;
      let resolvedEmail = user.email?.trim().toLowerCase() || "";

      if (account?.provider === "github" && account.access_token) {
        const [orgs, emailBundle] = await Promise.all([
          listUserGitHubOrgs(account.access_token),
          fetchVerifiedGitHubEmails(account.access_token),
        ]);
        ghOrgs = orgs;
        verifiedEmails = emailBundle.verifiedEmails;
        if (!resolvedEmail) {
          resolvedEmail =
            emailBundle.primaryEmail ||
            (ghUsername
              ? `${ghUsername.toLowerCase()}@users.noreply.github.com`
              : "");
        }
      }

      if (!resolvedEmail) return false;

      const existing =
        getUserByEmail(resolvedEmail) ||
        (verifiedEmails || []).map((ve) => getUserByEmail(ve)).find(Boolean);

      const saved = await upsertWorkUser({
        email: resolvedEmail,
        verifiedEmails,
        name: user.name || ghUsername || undefined,
        image: user.image || undefined,
        department: !existing ? signupDepartment : undefined,
        role: !existing ? signupRole : undefined,
        whatIOwn: !existing ? signupWhatYouDo : undefined,
        githubToken:
          account?.provider === "github" ? account.access_token : undefined,
        githubUsername: ghUsername,
        githubOrgs: ghOrgs,
      });

      user.id = saved.id;
      user.email = saved.email;
      user.name = saved.name;
      user.workEmail = saved.workEmail;
      user.verifiedEmails = saved.verifiedEmails;
      user.role = saved.role;
      user.department = saved.department;
      user.onboardingCompleted = Boolean(saved.onboardingCompleted);
      user.activeOrgId = saved.activeOrgId || null;
      user.githubToken =
        saved.connections?.github?.accessToken || saved.githubToken;
      user.githubUsername =
        saved.connections?.github?.username || saved.githubUsername;
      user.githubOrgs = saved.connections?.github?.orgs || saved.githubOrgs;
      return true;
    },
    async jwt({ token, user }) {
      await ensureGraphHydrated();

      if (user) {
        token.authVersion = 2;
        token.id = user.id;
        token.email = user.email || token.email;
        token.name = user.name || token.name;
        token.workEmail = user.workEmail;
        token.verifiedEmails = user.verifiedEmails;
        token.role = user.role;
        token.department = user.department;
        token.onboardingCompleted = Boolean(user.onboardingCompleted);
        token.activeOrgId = user.activeOrgId || null;
        if (user.githubToken) token.githubToken = user.githubToken;
        if (user.githubUsername) token.githubUsername = user.githubUsername;
        if (user.githubOrgs) token.githubOrgs = user.githubOrgs;
      }

      if (token.email) {
        let latest =
          (token.id ? getUserById(token.id) : undefined) ||
          getUserByEmail(token.email);

        if (!latest) {
          const isRealSession =
            token.authVersion === 2 || isRealAccountTokenId(token.id);
          if (!isRealSession) {
            delete token.id;
            delete token.email;
            delete token.name;
            delete token.role;
            delete token.department;
            return {};
          }

          // Re-materialize verified user onto this serverless instance when cold
          latest = await upsertWorkUser({
            id: token.id,
            email: token.email,
            workEmail: token.workEmail,
            verifiedEmails: token.verifiedEmails,
            name: typeof token.name === "string" ? token.name : undefined,
            role: token.role,
            department: token.department,
            onboardingCompleted: token.onboardingCompleted,
            activeOrgId: token.activeOrgId || undefined,
            githubToken: token.githubToken,
            githubUsername: token.githubUsername,
            githubOrgs: token.githubOrgs,
          });
        }

        token.authVersion = 2;
        token.id = latest.id;
        token.email = latest.email;
        token.name = latest.name;
        token.workEmail = latest.workEmail;
        token.verifiedEmails = latest.verifiedEmails;
        token.role = latest.role;
        token.department = latest.department;
        token.onboardingCompleted = Boolean(latest.onboardingCompleted);
        token.activeOrgId = latest.activeOrgId || null;
        token.githubToken =
          latest.connections?.github?.accessToken ||
          latest.githubToken ||
          token.githubToken;
        token.githubUsername =
          latest.connections?.github?.username ||
          latest.githubUsername ||
          token.githubUsername;
        token.githubOrgs =
          latest.connections?.github?.orgs ||
          latest.githubOrgs ||
          token.githubOrgs;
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

      await ensureGraphHydrated();
      const latest = getUserById(token.id) || getUserByEmail(token.email);

      session.user.id = latest?.id || token.id;
      session.user.name =
        latest?.name || (typeof token.name === "string" ? token.name : "");
      session.user.email = latest?.email || token.email;
      session.user.workEmail = latest?.workEmail || token.workEmail || null;
      session.user.role = latest?.role || token.role || "Team Member";
      session.user.department =
        latest?.department || token.department || "Operations";
      session.user.onboardingCompleted = Boolean(
        latest ? latest.onboardingCompleted : token.onboardingCompleted,
      );
      session.user.activeOrgId =
        (latest ? latest.activeOrgId : token.activeOrgId) || null;
      session.user.githubConnected = Boolean(
        latest?.connections?.github?.accessToken ||
        latest?.githubToken ||
        token.githubToken,
      );
      session.user.githubUsername =
        latest?.connections?.github?.username ||
        latest?.githubUsername ||
        token.githubUsername ||
        null;
      session.user.githubOrgs =
        latest?.connections?.github?.orgs ||
        latest?.githubOrgs ||
        token.githubOrgs ||
        [];
      return session;
    },
  },
};
