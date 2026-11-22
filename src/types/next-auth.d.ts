/**
 * @title NextAuth Type Augmentations
 * @notice Extends `Session`, `User`, and `JWT` interfaces with role, department, org, and onboarding state.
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
      onboardingCompleted: boolean;
      activeOrgId: string | null;
      image?: string | null;
      githubConnected?: boolean;
      githubUsername?: string | null;
    };
  }

  interface User {
    id: string;
    role?: string;
    department?: Department;
    onboardingCompleted?: boolean;
    activeOrgId?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: string;
    department?: Department;
    onboardingCompleted?: boolean;
    activeOrgId?: string | null;
    githubUsername?: string;
  }
}
