/**
 * @title In-process audit buffer
 * @notice Keeps the newest events in this server process so Activity can show a log that Neo4j has not caught up to yet.
 */
import type { AuditEvent } from "@/lib/types";

const MAX_MEMORY_EVENTS = 300;

declare global {
  // eslint-disable-next-line no-var
  var __teamCheatSheetAuditMemory: AuditEvent[] | undefined;
}

function buffer(): AuditEvent[] {
  if (!global.__teamCheatSheetAuditMemory) {
    global.__teamCheatSheetAuditMemory = [];
  }
  return global.__teamCheatSheetAuditMemory;
}

export function rememberAuditEvent(event: AuditEvent): void {
  const events = buffer().filter((item) => item.id !== event.id);
  events.unshift(event);
  global.__teamCheatSheetAuditMemory = events.slice(0, MAX_MEMORY_EVENTS);
}

export function listMemoryAuditEvents(): AuditEvent[] {
  return buffer().slice();
}

export function getMemoryAuditEvent(id: string): AuditEvent | null {
  return buffer().find((event) => event.id === id) || null;
}
