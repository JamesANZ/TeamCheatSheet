/**
 * @title Root Application Layout
 * @notice Wraps all pages in NextAuth session state and the top navigation header.
 */
import type { Metadata } from "next";
import "./globals.css";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { AppNavbar } from "@/components/layout/app-navbar";

export const metadata: Metadata = {
  title: "TeamCheatSheet: AI Capability Cards",
  description:
    "Share the tools and context coworkers need to work smoothly with each team and get more out of AI.",
};

/**
 * @notice Renders the global HTML shell, session provider, and navigation bar.
 * @param props React child nodes.
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <AuthSessionProvider>
          <AppNavbar />
          <main>{children}</main>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
