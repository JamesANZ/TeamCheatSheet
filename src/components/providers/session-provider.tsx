/**
 * @title Client Session Provider
 * @notice Wraps client components in NextAuth's `SessionProvider`.
 */
"use client";

import { SessionProvider } from "next-auth/react";
import { ReactNode } from "react";

/**
 * @notice Provides NextAuth session state to descendant client components.
 * @param props Child React nodes.
 */
export function AuthSessionProvider({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
