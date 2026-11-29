/**
 * @notice Resolves the app's `@/` imports when Node runs TypeScript unit tests.
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const relative = specifier.slice(2);
    const withExt = /\.[a-z]+$/i.test(relative) ? relative : `${relative}.ts`;
    const target = new URL(`../src/${withExt}`, import.meta.url);
    return nextResolve(target.href, context);
  }
  return nextResolve(specifier, context);
}
