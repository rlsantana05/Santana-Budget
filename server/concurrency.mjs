/**
 * Returns true only when both timestamps parse cleanly and the server row has
 * a strictly newer `updated_at` than the client's last synced timestamp.
 */
export function isStaleExpectedTimestamp(serverUpdatedAt, expectedUpdatedAt) {
  if (typeof serverUpdatedAt !== 'string' || typeof expectedUpdatedAt !== 'string') {
    return false;
  }
  if (!serverUpdatedAt.trim() || !expectedUpdatedAt.trim()) {
    return false;
  }
  const serverMs = Date.parse(serverUpdatedAt);
  const expectedMs = Date.parse(expectedUpdatedAt);
  if (!Number.isFinite(serverMs) || !Number.isFinite(expectedMs)) {
    return false;
  }
  return serverMs > expectedMs;
}
