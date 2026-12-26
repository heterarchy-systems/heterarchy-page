import { expectBoolean, expectInteger, expectNonEmptyString, expectRecord, expectString, field, requireField, WireDecodeError } from '../../../shared/decode';
import type { ForgeErrorDetails, HealthzResponse } from '../types';

export function decodeForgeErrorDetails(value: unknown, path: string): ForgeErrorDetails {
  const rec = expectRecord(value, path);
  return {
    code: field(rec, 'code', path, expectNonEmptyString),
    message: field(rec, 'message', path, expectString),
    category: field(rec, 'category', path, expectString),
    retryable: field(rec, 'retryable', path, expectBoolean),
    recovery_action: field(rec, 'recovery_action', path, expectString),
    recovery_hint: field(rec, 'recovery_hint', path, expectString),
  };
}

export class ForgeEnvelopeFailure extends Error {
  public constructor(details: ForgeErrorDetails) {
    super(`${details.code}: ${details.message}`);
    this.name = 'ForgeEnvelopeFailure';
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
  field(rec, 'request_id', path, expectNonEmptyString);
  const ok = field(rec, 'ok', path, expectBoolean);
  if (!ok) {
    const details = field(rec, 'error', path, decodeForgeErrorDetails);
    throw new ForgeEnvelopeFailure(details);
  }
  return field(rec, 'result', path, decodeResult);
}

export function decodeHealthzResponse(value: unknown): HealthzResponse {
  const rec = expectRecord(value, 'healthz');
  const statusVal = field(rec, 'status', 'healthz', expectString);
  if (statusVal !== 'alive') {
    throw new WireDecodeError('healthz.status', `expected "alive", got "${statusVal}"`);
  }
  return {
    status: 'alive',
    requestId: field(rec, 'request_id', 'healthz', expectNonEmptyString),
  };
}

export function requireCorrelation(actual: string | number, expected: string | number, path: string): void {
  if (actual !== expected) {
    throw new WireDecodeError(path, `does not match requested value ${String(expected)}`);
  }
}
