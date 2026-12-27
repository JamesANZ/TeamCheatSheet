# Security

## Reporting a vulnerability

Please report vulnerabilities privately using GitHub's [private vulnerability reporting](https://github.com/JamesANZ/TeamCheatSheet/security/advisories/new) (Security tab → "Report a vulnerability").

Never open a public issue, pull request or discussion about a vulnerability. This repo is public, and a public description of a hole is a map for attackers.

## How this repo is protected

1. **Static analysis:** CodeQL scans the codebase, and `eslint-plugin-security` rules run on every lint.
2. **Secret scanning:** gitleaks (configured in `.gitleaks.toml`) keeps keys and tokens out of commits.
3. **Dependency checks:** `npm run security:audit` fails on high or critical vulnerabilities, and Dependabot opens weekly update PRs.
4. **AI review on every PR:** an advisory Claude security review of each diff catches logic bugs scanners miss.
5. **Weekly AI sweep:** the codebase is split into small areas, each reviewed by its own agent, and every finding becomes a fix spec.
6. **Private findings:** finding details go only to a private repo; public logs show a count and nothing else.

## Where findings go

Findings are filed in the private repo `JamesANZ/security-findings`. Public workflow logs show only a summary count of findings by severity, never titles, file paths or descriptions.
