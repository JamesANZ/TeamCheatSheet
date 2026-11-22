/**
 * @title Root Application Layout
 * @notice Wraps all pages in NextAuth session state and the top navigation header.
 */
import type { Metadata } from "next";
import "./globals.css";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { AppNavbar } from "@/components/layout/app-navbar";

export const metadata: Metadata = {
  title: "TeamCheatSheet · Skill Cards for Work AI",
  description:
    "Give coworkers the tool access, exact links, and plain-English context so their AI can answer questions on its own.",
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
      <body className="min-h-screen bg-canvas text-ink antialiased selection:bg-brand-100 selection:text-brand-900">
        <AuthSessionProvider>
          <AppNavbar />
          <main>{children}</main>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
