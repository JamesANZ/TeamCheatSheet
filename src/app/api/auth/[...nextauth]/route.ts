/**
 * @title NextAuth Route Handler
 * @notice Exposes GET and POST authentication endpoints for NextAuth.
 */
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth/options";

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
