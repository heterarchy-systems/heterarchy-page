import { enumOf, expectBoolean, expectLiteralFalse, expectLiteralTrue, expectNonEmptyString, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, positiveInt } from '../../../shared/decode';
import { parseActivityId, parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import { decodeForgeEnvelope, requireCorrelation } from './envelopeHelpers';
import type { ForgeWorkspaceScope, ForgeWriterLeaseBlockingReason, ForgeWriterLeaseGetRequest, ForgeWriterLeaseGetResult, ForgeWriterLeaseRecoveryAction, ForgeWriterLeaseScopeEntry, ForgeWriterLeaseScopeKind, ForgeWriterLeaseState, ForgeWriterLeaseStatus } from '../types';

function decodeForgeWriterLeaseScope(value: unknown, path: string): ForgeWorkspaceScope {
  const rec = expectRecord(value, path);
  const locatorRec = field(rec, 'locator', path, expectRecord);
  return {
    workspace_id: field(rec, 'workspace_id', path, parseWorkspaceId),
    workspace_revision: field(rec, 'workspace_revision', path, parseWorkspaceRevision),
    locator: {
      location_id: field(locatorRec, 'location_id', `${path}.locator`, parseLocationId),
      expected_revision: field(locatorRec, 'expected_revision', `${path}.locator`, parseLocationRevision),
      relative_root: field(locatorRec, 'relative_root', `${path}.locator`, expectString),
    },
  };
}

function decodeForgeWriterLeaseScopeEntry(value: unknown, path: string): ForgeWriterLeaseScopeEntry {
  const rec = expectRecord(value, path);
  const kind: ForgeWriterLeaseScopeKind = field(rec, 'kind', path, enumOf(['exact_path', 'directory_subtree'] as const));
  return {
    kind,
    pathBase64: field(rec, 'path_base64', path, expectString),
  };
}

function decodeForgeWriterLeaseGetResult(value: unknown, path: string): ForgeWriterLeaseGetResult {
  const rec = expectRecord(value, path);
  const found = field(rec, 'found', path, expectBoolean);
  if (!found) {
    return { found: expectLiteralFalse(found, `${path}.found`) };
  }

  const state: ForgeWriterLeaseState = field(rec, 'state', path, enumOf(['active', 'released'] as const));
  const status: ForgeWriterLeaseStatus = field(rec, 'status', path, enumOf(['active', 'expired_recovery_required', 'released'] as const));
  const blockingReason: ForgeWriterLeaseBlockingReason = nullableField(rec, 'blocking_reason', path, enumOf(['expired_writer_lease'] as const));
  const recoveryAction: ForgeWriterLeaseRecoveryAction = field(rec, 'recovery_action', path, enumOf(['none', 'writer_lease_recovery_release'] as const));
  return {
    found: expectLiteralTrue(found, `${path}.found`),
    scope: field(rec, 'scope', path, decodeForgeWriterLeaseScope),
    writer_lease_id: field(rec, 'writer_lease_id', path, expectNonEmptyString),
    workspace_id: field(rec, 'workspace_id', path, parseWorkspaceId),
    activity_id: field(rec, 'activity_id', path, parseActivityId),
    owner_activity_id: field(rec, 'owner_activity_id', path, parseActivityId),
    agent_id: field(rec, 'agent_id', path, expectNonEmptyString),
    session_id: nullableField(rec, 'session_id', path, expectNonEmptyString),
    owner_session_id: nullableField(rec, 'owner_session_id', path, expectNonEmptyString),
    revision: field(rec, 'revision', path, positiveInt),
    state,
    observed_at_ms: field(rec, 'observed_at_ms', path, nonNegativeInt),
    status,
    blocking_reason: blockingReason,
    recovery_action: recoveryAction,
    acquired_at_ms: field(rec, 'acquired_at_ms', path, nonNegativeInt),
    updated_at_ms: field(rec, 'updated_at_ms', path, nonNegativeInt),
    lease_until_ms: field(rec, 'lease_until_ms', path, nonNegativeInt),
    scopes: field(rec, 'scopes', path, listOf(decodeForgeWriterLeaseScopeEntry)),
    total_scope_count: field(rec, 'total_scope_count', path, nonNegativeInt),
    scope_offset: field(rec, 'scope_offset', path, nonNegativeInt),
    next_scope_offset: nullableField(rec, 'next_scope_offset', path, nonNegativeInt),
    scope_page_limit: field(rec, 'scope_page_limit', path, positiveInt),
  };
}

function requireForgeWriterLeaseScopeMatch(
  actual: ForgeWorkspaceScope,
  expected: ForgeWorkspaceScope,
  path: string,
): void {
  requireCorrelation(actual.workspace_id, expected.workspace_id, `${path}.workspace_id`);
  requireCorrelation(
    actual.workspace_revision,
    expected.workspace_revision,
    `${path}.workspace_revision`,
  );
  requireCorrelation(actual.locator.location_id, expected.locator.location_id, `${path}.locator.location_id`);
  requireCorrelation(
    actual.locator.expected_revision,
    expected.locator.expected_revision,
    `${path}.locator.expected_revision`,
  );
  requireCorrelation(actual.locator.relative_root, expected.locator.relative_root, `${path}.locator.relative_root`);
}

export function decodeForgeWriterLeaseGetEnvelope(
  value: unknown,
  request: ForgeWriterLeaseGetRequest,
): ForgeWriterLeaseGetResult {
  return decodeForgeEnvelope(value, 'forge.writerLease.get', (raw, path) => {
    const result = decodeForgeWriterLeaseGetResult(raw, path);
    if (result.found) {
      requireForgeWriterLeaseScopeMatch(result.scope, request.scope, `${path}.scope`);
      requireCorrelation(result.workspace_id, request.scope.workspace_id, `${path}.workspace_id`);
      requireCorrelation(result.writer_lease_id, request.writerLeaseId, `${path}.writer_lease_id`);
      requireCorrelation(result.revision, request.expectedRevision, `${path}.revision`);
      requireCorrelation(result.owner_activity_id, result.activity_id, `${path}.owner_activity_id`);
      requireCorrelation(
        result.owner_session_id ?? '',
        result.session_id ?? '',
        `${path}.owner_session_id`,
      );
    }
    return result;
  });
}
