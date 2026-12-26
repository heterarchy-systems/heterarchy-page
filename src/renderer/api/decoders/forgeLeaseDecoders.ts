// Domain decoders (forgeLeaseDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectBoolean, expectEnum, expectInteger, expectLiteralFalse, expectLiteralTrue, expectNonEmptyString, expectNullable, expectRecord, expectString, requireField } from '../../../shared/decode';
import { parseActivityId, parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import { decodeForgeEnvelope, requireCorrelation } from './envelopeHelpers';
import type { ForgeWorkspaceScope, ForgeWriterLeaseBlockingReason, ForgeWriterLeaseGetRequest, ForgeWriterLeaseGetResult, ForgeWriterLeaseRecoveryAction, ForgeWriterLeaseScopeEntry, ForgeWriterLeaseScopeKind, ForgeWriterLeaseState, ForgeWriterLeaseStatus } from '../types';

function decodeForgeWriterLeaseScope(value: unknown, path: string): ForgeWorkspaceScope {
  const rec = expectRecord(value, path);
  const locatorRec = expectRecord(requireField(rec, 'locator', path), `${path}.locator`);
  return {
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    workspace_revision: parseWorkspaceRevision(
      requireField(rec, 'workspace_revision', path),
      `${path}.workspace_revision`,
    ),
    locator: {
      location_id: parseLocationId(
        requireField(locatorRec, 'location_id', `${path}.locator`),
        `${path}.locator.location_id`,
      ),
      expected_revision: parseLocationRevision(
        requireField(locatorRec, 'expected_revision', `${path}.locator`),
        `${path}.locator.expected_revision`,
      ),
      relative_root: expectString(
        requireField(locatorRec, 'relative_root', `${path}.locator`),
        `${path}.locator.relative_root`,
      ),
    },
  };
}

function decodeForgeWriterLeaseScopeEntry(value: unknown, path: string): ForgeWriterLeaseScopeEntry {
  const rec = expectRecord(value, path);
  const kind: ForgeWriterLeaseScopeKind = expectEnum(
    requireField(rec, 'kind', path),
    `${path}.kind`,
    ['exact_path', 'directory_subtree'] as const,
  );
  return {
    kind,
    pathBase64: expectString(requireField(rec, 'path_base64', path), `${path}.path_base64`),
  };
}

function decodeForgeWriterLeaseGetResult(value: unknown, path: string): ForgeWriterLeaseGetResult {
  const rec = expectRecord(value, path);
  const found = expectBoolean(requireField(rec, 'found', path), `${path}.found`);
  if (!found) {
    return { found: expectLiteralFalse(found, `${path}.found`) };
  }

  const state: ForgeWriterLeaseState = expectEnum(
    requireField(rec, 'state', path),
    `${path}.state`,
    ['active', 'released'] as const,
  );
  const status: ForgeWriterLeaseStatus = expectEnum(
    requireField(rec, 'status', path),
    `${path}.status`,
    ['active', 'expired_recovery_required', 'released'] as const,
  );
  const blockingReason: ForgeWriterLeaseBlockingReason = expectNullable(
    requireField(rec, 'blocking_reason', path),
    `${path}.blocking_reason`,
    (raw, p) => expectEnum(raw, p, ['expired_writer_lease'] as const),
  );
  const recoveryAction: ForgeWriterLeaseRecoveryAction = expectEnum(
    requireField(rec, 'recovery_action', path),
    `${path}.recovery_action`,
    ['none', 'writer_lease_recovery_release'] as const,
  );
  return {
    found: expectLiteralTrue(found, `${path}.found`),
    scope: decodeForgeWriterLeaseScope(requireField(rec, 'scope', path), `${path}.scope`),
    writer_lease_id: expectNonEmptyString(
      requireField(rec, 'writer_lease_id', path),
      `${path}.writer_lease_id`,
    ),
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    activity_id: parseActivityId(requireField(rec, 'activity_id', path), `${path}.activity_id`),
    owner_activity_id: parseActivityId(
      requireField(rec, 'owner_activity_id', path),
      `${path}.owner_activity_id`,
    ),
    agent_id: expectNonEmptyString(requireField(rec, 'agent_id', path), `${path}.agent_id`),
    session_id: expectNullable(
      requireField(rec, 'session_id', path),
      `${path}.session_id`,
      expectNonEmptyString,
    ),
    owner_session_id: expectNullable(
      requireField(rec, 'owner_session_id', path),
      `${path}.owner_session_id`,
      expectNonEmptyString,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    state,
    observed_at_ms: expectInteger(
      requireField(rec, 'observed_at_ms', path),
      `${path}.observed_at_ms`,
      { min: 0 },
    ),
    status,
    blocking_reason: blockingReason,
    recovery_action: recoveryAction,
    acquired_at_ms: expectInteger(
      requireField(rec, 'acquired_at_ms', path),
      `${path}.acquired_at_ms`,
      { min: 0 },
    ),
    updated_at_ms: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
      { min: 0 },
    ),
    lease_until_ms: expectInteger(
      requireField(rec, 'lease_until_ms', path),
      `${path}.lease_until_ms`,
      { min: 0 },
    ),
    scopes: decodeArray(
      requireField(rec, 'scopes', path),
      `${path}.scopes`,
      decodeForgeWriterLeaseScopeEntry,
    ),
    total_scope_count: expectInteger(
      requireField(rec, 'total_scope_count', path),
      `${path}.total_scope_count`,
      { min: 0 },
    ),
    scope_offset: expectInteger(
      requireField(rec, 'scope_offset', path),
      `${path}.scope_offset`,
      { min: 0 },
    ),
    next_scope_offset: expectNullable(
      requireField(rec, 'next_scope_offset', path),
      `${path}.next_scope_offset`,
      (raw, p) => expectInteger(raw, p, { min: 0 }),
    ),
    scope_page_limit: expectInteger(
      requireField(rec, 'scope_page_limit', path),
      `${path}.scope_page_limit`,
      { min: 1 },
    ),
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
