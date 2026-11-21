/**
 * @title NextAuth Type Augmentations
 * @notice Extends `Session`, `User`, and `JWT` interfaces with TeamCheatSheet department, role, and GitHub state.
 */
import "next-auth";
import { Department } from "@/lib/types";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      role: string;
      department: Department;
      image?: string | null;
      githubConnected?: boolean;
      githubUsername?: string | null;
    };
  }

  interface User {
    id: string;
    role?: string;
    department?: Department;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: string;
    department?: Department;
    githubUsername?: string;
  }
}
