/**
 * @title Work-domain email proof
 * @notice Pure checks for the 6-digit code sent before an organisation can claim a company domain.
 */

import crypto from "crypto";
import type { WorkUser } from "@/lib/types";

const PERSONAL_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "fastmail.com",
  "users.noreply.github.com",
]);

export const DOMAIN_CODE_TTL_MS = 15 * 60 * 1000;
export const DOMAIN_CODE_RESEND_COOLDOWN_MS = 60 * 1000;
export const DOMAIN_CODE_MAX_SENDS_PER_HOUR = 5;
export const DOMAIN_CODE_MAX_ATTEMPTS = 5;

export function isPersonalEmailDomain(domain: string): boolean {
  return PERSONAL_EMAIL_DOMAINS.has(domain.trim().toLowerCase());
}

/**
 * @notice Turns " @Company.com " into "company.com", or null when it is not a company domain.
 */
export function normalizeCompanyDomain(raw: string): string | null {
  const domain = raw.trim().toLowerCase().replace(/^@/, "");
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
      domain,
    )
  ) {
    return null;
  }
  if (isPersonalEmailDomain(domain)) return null;
  return domain;
}

export function emailDomain(email: string): string | null {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]?.includes(".")) return null;
  return parts[1];
}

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
