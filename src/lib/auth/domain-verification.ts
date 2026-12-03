/**
 * @title Work-domain email proof
 * @notice Pure checks for the 6-digit code sent before an organisation can claim a company domain.
 */

import crypto from "crypto";
import { emailDomain, normalizeCompanyDomain } from "@/lib/auth/company-mail";
import type { WorkUser } from "@/lib/types";

export {
  companyMailError,
  domainProofRequiredMessage,
  emailDomain,
  isPersonalEmailDomain,
  normalizeCompanyDomain,
  parseCompanyMail,
  proofDestination,
} from "@/lib/auth/company-mail";
export type { ParsedCompanyMail } from "@/lib/auth/company-mail";

export const DOMAIN_CODE_TTL_MS = 15 * 60 * 1000;
export const DOMAIN_CODE_RESEND_COOLDOWN_MS = 60 * 1000;
export const DOMAIN_CODE_MAX_SENDS_PER_HOUR = 5;
export const DOMAIN_CODE_MAX_ATTEMPTS = 5;

/**
 * @notice Addresses that have already proven inbox access.
 * A password signup address does not count until a code is confirmed.
 * An OAuth sign-in address does, because the provider already checked the inbox.
 */
export function provenWorkEmails(
  user: Pick<
    WorkUser,
    "email" | "passwordHash" | "verifiedEmails" | "inboxVerifiedEmails"
  >,
): string[] {
  const inbox = (user.inboxVerifiedEmails || [])
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes("@"));
  const listed = (user.verifiedEmails || [])
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes("@"));
  const signup = user.email.trim().toLowerCase();
  const emails = user.passwordHash
    ? [
        ...inbox,
        ...listed.filter((email) => email !== signup || inbox.includes(email)),
      ]
    : [...inbox, ...listed, signup];
  return Array.from(new Set(emails.filter((email) => email.includes("@"))));
}

export function userHasProvenDomain(
  user: Pick<
    WorkUser,
    "email" | "passwordHash" | "verifiedEmails" | "inboxVerifiedEmails"
  >,
  domain: string,
): boolean {
  const clean = normalizeCompanyDomain(domain);
  if (!clean) return false;
  return provenWorkEmails(user).some((email) => emailDomain(email) === clean);
}

export function hashDomainCode(email: string, code: string): string {
  const pepper = process.env.NEXTAUTH_SECRET || "teamcheatsheet-domain-code";
  return crypto
    .createHash("sha256")
    .update(`${pepper}|${email.trim().toLowerCase()}|${code.trim()}`)
    .digest("hex");
}

export function domainCodesMatch(
  storedHash: string,
  candidateHash: string,
): boolean {
  const left = Buffer.from(storedHash);
  const right = Buffer.from(candidateHash);
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

export function newDomainCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}
