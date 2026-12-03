/**
 * @title Company mailbox parsing
 * @notice Turns a work email, or a bare domain, into the organisation domain and the address a code can be sent to.
 */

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

const DOMAIN_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function isPersonalEmailDomain(domain: string): boolean {
  return PERSONAL_EMAIL_DOMAINS.has(domain.trim().toLowerCase());
}

export function emailDomain(email: string): string | null {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]?.includes(".")) return null;
  return parts[1];
}

export type ParsedCompanyMail =
  | { ok: true; domain: string; mailbox: string | null }
  | { ok: false; reason: "empty" | "personal" | "invalid" };

/**
 * @notice Accepts you@company.com, @company.com, or company.com.
 * A company email is the proof destination. The domain is the part after @.
 */
export function parseCompanyMail(raw: string): ParsedCompanyMail {
  const value = raw.trim().toLowerCase();
  if (!value) return { ok: false, reason: "empty" };

  const stripped = value.replace(/^@/, "");
  if (stripped.includes("@")) {
    const domain = emailDomain(stripped);
    if (!domain) return { ok: false, reason: "invalid" };
    if (isPersonalEmailDomain(domain)) return { ok: false, reason: "personal" };
    if (!DOMAIN_PATTERN.test(domain)) return { ok: false, reason: "invalid" };
    return { ok: true, domain, mailbox: stripped };
  }

  if (isPersonalEmailDomain(stripped)) return { ok: false, reason: "personal" };
  if (!DOMAIN_PATTERN.test(stripped)) return { ok: false, reason: "invalid" };
  return { ok: true, domain: stripped, mailbox: null };
}

/** @notice Company domain from an email or a bare domain. Personal inboxes return null. */
export function normalizeCompanyDomain(raw: string): string | null {
  const parsed = parseCompanyMail(raw);
  return parsed.ok ? parsed.domain : null;
}

export function companyMailError(
  reason: "empty" | "personal" | "invalid",
): string {
  if (reason === "personal") {
    return "Personal inboxes such as gmail.com cannot be an organisation domain. Use a company address like you@company.com, or join with an invite code.";
  }
  return "Enter a company email such as you@company.com. The confirmation code is sent to that address.";
}

/**
 * @notice Where the confirmation code goes.
 * The typed mailbox wins. Otherwise the signed-in address is used when it is already on that domain.
 */
export function proofDestination(
  parsed: { domain: string; mailbox: string | null },
  accountEmail?: string | null,
): string | null {
  if (parsed.mailbox) return parsed.mailbox;
  const account = accountEmail?.trim().toLowerCase() || "";
  if (account && emailDomain(account) === parsed.domain) return account;
  return null;
}

export function domainProofRequiredMessage(
  destination: string,
  domain: string,
): string {
  return `Confirm the code emailed to ${destination} before this organisation can use @${domain}.`;
}
