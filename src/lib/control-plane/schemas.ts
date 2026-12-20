/**
 * @title Control plane schemas
 * @notice Platform-neutral types for projects, scopes, specs and actions.
 */
import { z } from "zod";

const NonEmpty = z.string().min(1);

export const ResourceSelector = z.object({
  type: NonEmpty,
  match: NonEmpty,
  access: z.enum(["read", "write"]),
});
export type ResourceSelector = z.infer<typeof ResourceSelector>;

export const Scope = z.object({
  connector: NonEmpty,
  account: NonEmpty,
  resources: z.array(ResourceSelector).min(1),
});
export type Scope = z.infer<typeof Scope>;

export const Project = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: NonEmpty,
  department: NonEmpty,
  owner: NonEmpty,
  scopes: z.array(Scope).min(1),
});
export type Project = z.infer<typeof Project>;

export const Registry = z.object({
  alwaysAllowed: z.array(z.string()),
  projects: z.array(Project),
});
export type Registry = z.infer<typeof Registry>;

export const Spec = z.object({
  projectId: NonEmpty,
  filedBy: NonEmpty,
  goal: NonEmpty,
  inScope: z.array(NonEmpty).min(1),
  outOfScope: z.array(NonEmpty).min(1),
  acceptance: z.array(NonEmpty).min(1),
  notes: z.string().optional(),
});
export type Spec = z.infer<typeof Spec>;

export const Action = z.object({
  connector: NonEmpty,
  verb: NonEmpty,
  resource: z.object({ type: NonEmpty, ref: NonEmpty }),
  payload: z.unknown(),
});
export type Action = z.infer<typeof Action>;
