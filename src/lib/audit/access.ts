/**
 * @title Audit visibility
 * @notice Decides who may open an Activity log: the asker, a card owner, or an org admin.
 */
import type { AuditEvent } from "@/lib/types";

export interface AuditViewer {
  userId: string;
  adminOrgIds: string[];
}

export function canViewAuditEvent(
  event: Pick<AuditEvent, "actorUserId" | "cardOwnerIds" | "orgIds">,
  viewer: AuditViewer,
): boolean {
  if (event.actorUserId && event.actorUserId === viewer.userId) return true;
  if (event.cardOwnerIds.includes(viewer.userId)) return true;
  return event.orgIds.some((orgId) => viewer.adminOrgIds.includes(orgId));
}
