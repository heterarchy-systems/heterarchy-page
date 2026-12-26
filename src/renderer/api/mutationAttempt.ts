/**
 * Idempotency identity of one submission. Retrying the same fingerprint reuses its ids, so the server replays
 * it; a changed one gets fresh ids. The caller forgets the attempt once the server confirms it.
 */
export interface MutationAttempt<TIds> {
  readonly fingerprint: string;
  readonly ids: TIds;
}

export function resolveMutationAttempt<TIds>(
  previous: MutationAttempt<TIds> | null,
  fingerprint: string,
  createIds: () => TIds,
): MutationAttempt<TIds> {
  if (previous !== null && previous.fingerprint === fingerprint) {
    return previous;
  }
  return { fingerprint, ids: createIds() };
}

/** Stable fingerprint of a submission payload (key order as written by the caller). */
export function mutationFingerprint(scope: string, payload: unknown): string {
  return `${scope}:${JSON.stringify(payload)}`;
}
