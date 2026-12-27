import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import security from "eslint-plugin-security";

// Security rules report as warnings for now; findings in existing code become their own specs.
const securityRecommended = security.configs.recommended;
const securityRulesAsWarnings = Object.fromEntries(
  Object.keys(securityRecommended.rules ?? {}).map((rule) => [rule, "warn"]),
);

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    ...securityRecommended,
    rules: securityRulesAsWarnings,
  },
  {
    rules: {
      // Existing screens sync refs during render and reset state in effects.
      // Keep reporting them without failing CI until those screens are rewritten.
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
