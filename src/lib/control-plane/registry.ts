/**
 * @title Registry validation
 * @notice Checks a registry against the schema, then for duplicate project ids
 *         and for projects with two scopes on the same connector and account.
 */
import { Registry } from "@/lib/control-plane/schemas";

export type RegistryValidation =
  | { ok: true; registry: Registry }
  | { ok: false; errors: string[] };

export function validateRegistry(input: unknown): RegistryValidation {
  const parsed = Registry.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => {
        const path = issue.path.map(String).join(".") || "(root)";
        return `${path}: ${issue.message}`;
      }),
    };
  }

  const registry = parsed.data;
  const errors: string[] = [];

  const idCounts = new Map<string, number>();
  for (const project of registry.projects) {
    idCounts.set(project.id, (idCounts.get(project.id) ?? 0) + 1);
  }
  for (const [id, count] of idCounts) {
    if (count > 1) {
      errors.push(`Duplicate project id "${id}" appears ${count} times`);
    }
  }

  for (const project of registry.projects) {
    const counts = new Map<string, { connector: string; account: string; count: number }>();
    for (const scope of project.scopes) {
      const key = JSON.stringify([scope.connector, scope.account]);
      const entry = counts.get(key);
      if (entry) entry.count += 1;
      else counts.set(key, { connector: scope.connector, account: scope.account, count: 1 });
    }
    for (const { connector, account, count } of counts.values()) {
      if (count > 1) {
        errors.push(
          `Project "${project.id}" has ${count} scopes for connector "${connector}" and account "${account}"`,
        );
      }
    }
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, registry };
}
