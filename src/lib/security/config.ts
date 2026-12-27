const DEFAULT_SECURITY_FINDINGS_REPO = "JamesANZ/security-findings";

export function securityFindingsRepo(
  env: Record<string, string | undefined>,
): string {
  const repo = env.SECURITY_FINDINGS_REPO;
  return repo ? repo : DEFAULT_SECURITY_FINDINGS_REPO;
}
