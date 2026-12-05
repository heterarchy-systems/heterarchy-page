/**
 * Strict runtime decoders for untrusted JSON (`unknown`) at network and IPC boundaries.
 *
 * Every function establishes a runtime invariant without `any` or blind validation casts.
 */

export class WireDecodeError extends Error {
  public readonly path: string;
  public readonly reason: string;

  public constructor(path: string, reason: string) {
    super(`Decode failure at ${path}: ${reason}`);
    this.name = 'WireDecodeError';
    this.path = path;
    this.reason = reason;
  }
}

const FORBIDDEN_PROTOTYPE_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export function isForbiddenPrototypeKey(key: string): boolean {
  return FORBIDDEN_PROTOTYPE_KEYS.has(key);
}

export function createNullProtoRecord<V>(): Record<string, V> {
  return Object.create(null) as Record<string, V>;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function expectRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
    throw new WireDecodeError(path, `expected object, got ${actual}`);
  }
  return value;
}

export function hasOwnField(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function requireField(record: Record<string, unknown>, key: string, path: string): unknown {
  if (!hasOwnField(record, key)) {
    throw new WireDecodeError(`${path}.${key}`, 'missing required field');
  }
  return record[key];
}

export function expectArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new WireDecodeError(path, `expected array, got ${typeof value}`);
  }
  return value;
}

export function decodeArray<T>(
  value: unknown,
  path: string,
  decodeItem: (item: unknown, itemPath: string) => T,
): readonly T[] {
  const rawList = expectArray(value, path);
  const out: T[] = [];
  for (let index = 0; index < rawList.length; index += 1) {
    out.push(decodeItem(rawList[index], `${path}[${String(index)}]`));
  }
  return out;
}

export function expectString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new WireDecodeError(path, `expected string, got ${typeof value}`);
  }
  return value;
}

export function expectNonEmptyString(value: unknown, path: string): string {
  const str = expectString(value, path);
  if (str.length === 0) {
    throw new WireDecodeError(path, 'expected non-empty string');
  }
  return str;
}

export function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new WireDecodeError(path, `expected boolean, got ${typeof value}`);
  }
  return value;
}

export function expectLiteralTrue(value: unknown, path: string): true {
  const flag = expectBoolean(value, path);
  if (!flag) {
    throw new WireDecodeError(path, 'expected literal boolean true');
  }
  return true;
}

export function expectLiteralFalse(value: unknown, path: string): false {
  const flag = expectBoolean(value, path);
  if (flag) {
    throw new WireDecodeError(path, 'expected literal boolean false');
  }
  return false;
}

export function expectNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new WireDecodeError(path, `expected finite number, got ${String(value)}`);
  }
  return value;
}

export function expectInteger(
  value: unknown,
  path: string,
  bounds?: { readonly min?: number; readonly max?: number },
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || !Number.isFinite(value)) {
    throw new WireDecodeError(path, `expected integer, got ${String(value)}`);
  }
  if (bounds?.min !== undefined && value < bounds.min) {
    throw new WireDecodeError(path, `expected integer >= ${String(bounds.min)}, got ${String(value)}`);
  }
  if (bounds?.max !== undefined && value > bounds.max) {
    throw new WireDecodeError(path, `expected integer <= ${String(bounds.max)}, got ${String(value)}`);
  }
  return value;
}

export function expectNullable<T>(
  value: unknown,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T,
): T | null {
  if (value === null) {
    return null;
  }
  return decoder(value, path);
}

export function expectOptionalField<T>(
  record: Record<string, unknown>,
  key: string,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T,
): T | undefined {
  if (!hasOwnField(record, key)) {
    return undefined;
  }
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  return decoder(value, `${path}.${key}`);
}

export function expectEnum<T extends string>(
  value: unknown,
  path: string,
  allowed: readonly T[],
): T {
  const str = expectString(value, path);
  for (const candidate of allowed) {
    if (candidate === str) {
      return candidate;
    }
  }
  throw new WireDecodeError(path, `unexpected enum value "${str}"`);
}

export function parseJsonText(rawText: string, path: string): unknown {
  try {
    const parsed: unknown = JSON.parse(rawText);
    return parsed;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'malformed JSON';
    throw new WireDecodeError(path, message);
  }
}
