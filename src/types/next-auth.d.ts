/**
 * @title NextAuth Type Augmentations
 * @notice Extends `Session`, `User`, and `JWT` interfaces with role, department, org, GitHub orgs, and onboarding state.
 */
import "next-auth";
import { Department } from "@/lib/types";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      workEmail?: string | null;
      role: string;
      department: Department;
      onboardingCompleted: boolean;
      activeOrgId: string | null;
      image?: string | null;
      githubConnected?: boolean;
      githubUsername?: string | null;
      githubOrgs?: string[];
    };
  }

  interface User {
    id: string;
    workEmail?: string;
    verifiedEmails?: string[];
    role?: string;
    department?: Department;
    onboardingCompleted?: boolean;
    activeOrgId?: string | null;
    githubToken?: string;
    githubUsername?: string;
    githubOrgs?: string[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    authVersion?: number;
    id?: string;
    workEmail?: string;
    verifiedEmails?: string[];
    role?: string;
    department?: Department;
    onboardingCompleted?: boolean;
    activeOrgId?: string | null;
    githubToken?: string;
    githubUsername?: string;
    githubOrgs?: string[];
  }
}
