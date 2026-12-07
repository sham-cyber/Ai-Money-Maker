// Dedicated synthetic identity for test-only records. NOT a Main auth token.
// This module is bundled only into staging, never aliased in the Main service.
export function getAuth() {
  return { userId: "staging-owner" };
}
