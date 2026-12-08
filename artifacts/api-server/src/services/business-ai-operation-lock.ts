const activeOwners = new Set<string>();

export function tryAcquireBusinessAIOperation(ownerId: string): boolean {
  if (activeOwners.has(ownerId)) return false;
  activeOwners.add(ownerId);
  return true;
}

export function releaseBusinessAIOperation(ownerId: string): void {
  activeOwners.delete(ownerId);
}

export function isBusinessAIOperationActive(ownerId: string): boolean {
  return activeOwners.has(ownerId);
}
