/**
 * @title Root Application Layout
 * @notice Wraps all pages in NextAuth session state and the top navigation header.
 */
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { AppNavbar } from "@/components/layout/app-navbar";

export const metadata: Metadata = {
  title: "TeamCheatSheet",
  description:
    "Share a Skill Card: connect a coworker's AI to your team's tools and knowledge, so it answers their questions from the source.",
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
      <body
        className={`${inter.variable} min-h-screen bg-canvas font-sans text-ink antialiased selection:bg-brand-100 selection:text-brand-950`}
      >
        <AuthSessionProvider>
          <AppNavbar />
          <main className="min-w-0">{children}</main>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
