export function targetLabel(systemId: string, entityId: string | null): string {
  return entityId ? `${systemId} (entity ${entityId})` : systemId;
}
