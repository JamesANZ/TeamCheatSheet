import type { Metadata } from "next";
import "./globals.css";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { AppNavbar } from "@/components/layout/app-navbar";

export const metadata: Metadata = {
  title: "Workbase — AI Capability Cards",
  description:
    "Package departmental expertise and tool connectors into private, shareable AI Capability Cards for Claude Enterprise, ChatGPT, Copilot, and built-in Q&A.",
};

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
