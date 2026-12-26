// Domain decoders (envelopeHelpers) — split from src/renderer/api/decoders.ts.

import { WireDecodeError, expectBoolean, expectInteger, expectNonEmptyString, expectRecord, expectString, requireField } from '../../../shared/decode';
import type { ForgeErrorDetails, HealthzResponse } from '../types';

export function decodeForgeErrorDetails(value: unknown, path: string): ForgeErrorDetails {
  const rec = expectRecord(value, path);
  return {
    code: expectNonEmptyString(requireField(rec, 'code', path), `${path}.code`),
    message: expectString(requireField(rec, 'message', path), `${path}.message`),
    category: expectString(requireField(rec, 'category', path), `${path}.category`),
    retryable: expectBoolean(requireField(rec, 'retryable', path), `${path}.retryable`),
    recovery_action: expectString(
      requireField(rec, 'recovery_action', path),
      `${path}.recovery_action`,
    ),
    recovery_hint: expectString(requireField(rec, 'recovery_hint', path), `${path}.recovery_hint`),
  };
}

export class ForgeEnvelopeFailure extends Error {
  public readonly requestId: string;
  public readonly details: ForgeErrorDetails;

  public constructor(requestId: string, details: ForgeErrorDetails) {
    super(`${details.code}: ${details.message}`);
    this.name = 'ForgeEnvelopeFailure';
    this.requestId = requestId;
    this.details = details;
  }
}

export function decodeForgeEnvelope<T>(
  value: unknown,
  path: string,
  decodeResult: (raw: unknown, resultPath: string) => T,
): T {
  const rec = expectRecord(value, path);
  const apiVersion = expectInteger(requireField(rec, 'forge_api', path), `${path}.forge_api`, {
    min: 1,
    max: 1,
  });
  if (apiVersion !== 1) {
    throw new WireDecodeError(`${path}.forge_api`, 'unsupported forge_api version');
  }
  const requestId = expectNonEmptyString(
    requireField(rec, 'request_id', path),
    `${path}.request_id`,
  );
  const ok = expectBoolean(requireField(rec, 'ok', path), `${path}.ok`);
  if (!ok) {
    const details = decodeForgeErrorDetails(requireField(rec, 'error', path), `${path}.error`);
    throw new ForgeEnvelopeFailure(requestId, details);
  }
  return decodeResult(requireField(rec, 'result', path), `${path}.result`);
}

export function decodeHealthzResponse(value: unknown): HealthzResponse {
  const rec = expectRecord(value, 'healthz');
  const statusVal = expectString(requireField(rec, 'status', 'healthz'), 'healthz.status');
  if (statusVal !== 'alive') {
    throw new WireDecodeError('healthz.status', `expected "alive", got "${statusVal}"`);
  }
  return {
    status: 'alive',
    requestId: expectNonEmptyString(
      requireField(rec, 'request_id', 'healthz'),
      'healthz.request_id',
    ),
  };
}

export function requireCorrelation(actual: string | number, expected: string | number, path: string): void {
  if (actual !== expected) {
    throw new WireDecodeError(path, `does not match requested value ${String(expected)}`);
  }
}
