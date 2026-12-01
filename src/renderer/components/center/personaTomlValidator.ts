import type { DiscussionPersonaItem, DiscussionPersonaRoleScope } from '../../api/types';

export const MAX_PERSONA_TOML_BYTES = 32 * 1024;

const VALID_ROLE_SCOPES: ReadonlySet<string> = new Set<DiscussionPersonaRoleScope>([
  'any',
  'debater',
  'moderator',
  'a',
  'b',
  'triad',
  'pack',
]);

const ALLOWED_ROOT_KEYS: ReadonlySet<string> = new Set([
  'schema_version',
  'id',
  'display_name',
  'description',
  'role_scope',
  'categories',
  'instructions',
]);

const ALLOWED_SEAT_KEYS: ReadonlySet<string> = new Set(['a', 'moderator', 'b']);

const PERSONA_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export interface PersonaDraftPreview {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly roleScope: DiscussionPersonaRoleScope;
  readonly categories: readonly string[];
  readonly summaryDetail: string;
}

export type PersonaTomlValidationResult =
  | { readonly ok: true; readonly preview: PersonaDraftPreview }
  | { readonly ok: false; readonly error: string };

interface ParsedTomlFields {
  readonly root: Map<string, string>;
  readonly seats: Map<string, string>;
  readonly hasSeatsSection: boolean;
}

function unescapeBasicString(raw: string): string {
  return raw
    .replaceAll('\\n', '\n')
    .replaceAll('\\t', '\t')
    .replaceAll('\\"', '"')
    .replaceAll('\\\\', '\\');
}

function readMultilineString(
  lines: readonly string[],
  startIndex: number,
  afterDelimiter: string,
  quote: '"""' | "'''",
): { readonly value: string; readonly nextIndex: number } | { readonly error: string } {
  const sameLineEnd = afterDelimiter.indexOf(quote);
  if (sameLineEnd >= 0) {
    const rawValue = afterDelimiter.slice(0, sameLineEnd);
    return {
      value: quote === '"""' ? unescapeBasicString(rawValue) : rawValue,
      nextIndex: startIndex + 1,
    };
  }
  const chunks: string[] = afterDelimiter.length > 0 ? [afterDelimiter] : [];
  for (let idx = startIndex + 1; idx < lines.length; idx += 1) {
    const line = lines[idx] ?? '';
    const closeAt = line.indexOf(quote);
    if (closeAt >= 0) {
      chunks.push(line.slice(0, closeAt));
      const joined = chunks.join('\n');
      return {
        value: quote === '"""' ? unescapeBasicString(joined) : joined,
        nextIndex: idx + 1,
      };
    }
    chunks.push(line);
  }
  return { error: `닫히지 않은 다중 줄 문자열(${quote})이 있습니다.` };
}

function stripInlineComment(rawValue: string): string {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < rawValue.length; i += 1) {
    const ch = rawValue[i];
    if (ch === '"' && !inSingle && rawValue[i - 1] !== '\\') {
      inDouble = !inDouble;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '#' && !inDouble && !inSingle) {
      return rawValue.slice(0, i).trim();
    }
  }
  return rawValue.trim();
}

function parsePersonaTomlStructure(source: string): ParsedTomlFields | { readonly error: string } {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const root = new Map<string, string>();
  const seats = new Map<string, string>();
  let inSeats = false;
  let hasSeatsSection = false;
  let index = 0;

  while (index < lines.length) {
    const trimmed = (lines[index] ?? '').trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      index += 1;
      continue;
    }
    if (trimmed.startsWith('[')) {
      if (trimmed !== '[seats]') {
        return { error: `지원하지 않는 TOML 섹션(${trimmed})입니다. [seats]만 허용됩니다.` };
      }
      inSeats = true;
      hasSeatsSection = true;
      index += 1;
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      return { error: `TOML 구문 오류(${String(index + 1)}행): key = value 형식이 필요합니다.` };
    }
    const key = trimmed.slice(0, eqIndex).trim();
    const targetMap = inSeats ? seats : root;
    const allowedKeys = inSeats ? ALLOWED_SEAT_KEYS : ALLOWED_ROOT_KEYS;
    if (!allowedKeys.has(key)) {
      return { error: `알 수 없는 필드 "${key}"가 포함되어 있습니다.` };
    }
    if (targetMap.has(key)) {
      return { error: `중복된 필드 "${key}"가 정의되어 있습니다.` };
    }

    const rhs = trimmed.slice(eqIndex + 1).trim();
    if (rhs.startsWith('"""') || rhs.startsWith("'''")) {
      const quote = rhs.startsWith('"""') ? '"""' : "'''";
      const multi = readMultilineString(lines, index, rhs.slice(3), quote);
      if ('error' in multi) {
        return multi;
      }
      targetMap.set(key, multi.value.trim());
      index = multi.nextIndex;
      continue;
    }
    targetMap.set(key, stripInlineComment(rhs));
    index += 1;
  }

  return { root, seats, hasSeatsSection };
}

function unquoteScalar(raw: string, fieldName: string): { readonly value: string } | { readonly error: string } {
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
  ) {
    const inner = raw.slice(1, -1);
    return { value: raw.startsWith('"') ? unescapeBasicString(inner).trim() : inner.trim() };
  }
  return { error: `"${fieldName}" 필드는 따옴표로 감싼 문자열이어야 합니다.` };
}

function parseCategoriesField(raw: string | undefined): { readonly values: readonly string[] } | { readonly error: string } {
  if (raw === undefined) {
    return { values: [] };
  }
  if (!raw.startsWith('[') || !raw.endsWith(']')) {
    return { error: '"categories" 필드는 문자열 배열(예: ["창업·비즈니스"])이어야 합니다.' };
  }
  const body = raw.slice(1, -1).trim();
  if (body.length === 0) {
    return { values: [] };
  }
  const items = body.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  const values: string[] = [];
  for (const item of items) {
    const parsed = unquoteScalar(item, 'categories');
    if ('error' in parsed) {
      return parsed;
    }
    if (parsed.value.length > 0) {
      values.push(parsed.value);
    }
  }
  return { values: values.slice(0, 8) };
}

function validateRequiredScalar(
  root: Map<string, string>,
  key: string,
  maxLength: number,
): { readonly value: string } | { readonly error: string } {
  const raw = root.get(key);
  if (raw === undefined) {
    return { error: `필수 필드 "${key}"가 누락되었습니다.` };
  }
  if (!raw.startsWith('"') && !raw.startsWith("'")) {
    return { value: raw.trim() };
  }
  const parsed = unquoteScalar(raw, key);
  if ('error' in parsed) {
    return parsed;
  }
  if (parsed.value.length === 0 || parsed.value.length > maxLength) {
    return { error: `"${key}" 길이는 1~${String(maxLength)}자여야 합니다.` };
  }
  return parsed;
}

interface ValidatedPersonaHeader {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly roleScope: DiscussionPersonaRoleScope;
  readonly categories: readonly string[];
}

function validateRawTomlBounds(rawToml: string): string | null {
  if (rawToml.trim().length === 0) {
    return '확인할 TOML 내용을 입력하거나 .toml 파일을 가져오세요.';
  }
  if (rawToml.includes('\0')) {
    return 'TOML 본문에 허용되지 않는 NUL 문자가 포함되어 있습니다.';
  }
  if (new TextEncoder().encode(rawToml).byteLength > MAX_PERSONA_TOML_BYTES) {
    return 'TOML 크기는 최대 32 KiB를 초과할 수 없습니다.';
  }
  return null;
}

function validatePersonaHeader(
  parsed: ParsedTomlFields,
  existingPersonas: readonly DiscussionPersonaItem[],
): ValidatedPersonaHeader | { readonly error: string } {
  if (parsed.root.get('schema_version') !== '1') {
    return { error: 'schema_version = 1 이어야 합니다.' };
  }
  const idRes = unquoteScalar(parsed.root.get('id') ?? '', 'id');
  if ('error' in idRes || !PERSONA_ID_PATTERN.test(idRes.value)) {
    return { error: 'id는 영문 소문자·숫자·하이픈(-)·밑줄(_) 조합(1~64자)이어야 합니다.' };
  }
  if (existingPersonas.some((item) => item.personaId === idRes.value)) {
    return {
      error: `이미 등록된 페르소나 ID("${idRes.value}")입니다. 기존 페르소나를 같은 ID로 덮어쓰지 않으므로 다른 id를 지정하세요.`,
    };
  }
  const nameRes = validateRequiredScalar(parsed.root, 'display_name', 120);
  if ('error' in nameRes) {
    return nameRes;
  }
  const descRes = validateRequiredScalar(parsed.root, 'description', 500);
  if ('error' in descRes) {
    return descRes;
  }
  const scopeRes = unquoteScalar(parsed.root.get('role_scope') ?? '', 'role_scope');
  if ('error' in scopeRes || !VALID_ROLE_SCOPES.has(scopeRes.value)) {
    return {
      error: 'role_scope는 "debater", "moderator", "any", "a", "b", "triad" 중 하나여야 합니다.',
    };
  }
  const categoriesRes = parseCategoriesField(parsed.root.get('categories'));
  if ('error' in categoriesRes) {
    return categoriesRes;
  }
  return {
    id: idRes.value,
    displayName: nameRes.value,
    description: descRes.value,
    roleScope: scopeRes.value as DiscussionPersonaRoleScope,
    categories: categoriesRes.values,
  };
}

function readSeatField(seats: Map<string, string>, key: string): string {
  return (seats.get(key) ?? '').replaceAll(/^["']|["']$/g, '').trim();
}

function readSingleInstructions(root: Map<string, string>): string {
  const instRaw = root.get('instructions');
  if (instRaw === undefined) {
    return '';
  }
  if (instRaw.startsWith('"') || instRaw.startsWith("'")) {
    const unquoted = unquoteScalar(instRaw, 'instructions');
    return 'value' in unquoted ? unquoted.value : '';
  }
  return instRaw;
}

function buildRoleScopedPreview(
  header: ValidatedPersonaHeader,
  parsed: ParsedTomlFields,
): PersonaTomlValidationResult {
  if (header.roleScope === 'triad' || header.roleScope === 'pack') {
    const hasAllSeats =
      parsed.hasSeatsSection &&
      readSeatField(parsed.seats, 'a').length > 0 &&
      readSeatField(parsed.seats, 'moderator').length > 0 &&
      readSeatField(parsed.seats, 'b').length > 0;
    if (!hasAllSeats) {
      return { ok: false, error: '세트 페르소나는 [seats]에 a, moderator, b를 모두 지정해야 합니다.' };
    }
    return {
      ok: true,
      preview: { ...header, summaryDetail: '3인 좌석(A · 중재자 · B) 구성 확인됨' },
    };
  }
  const trimmedInstructions = readSingleInstructions(parsed.root).trim();
  if (trimmedInstructions.length === 0) {
    return { ok: false, error: '단일 페르소나는 비어 있지 않은 instructions 본문이 필요합니다.' };
  }
  return {
    ok: true,
    preview: {
      ...header,
      summaryDetail: `지침 ${String(trimmedInstructions.length)}자 확인됨`,
    },
  };
}

export function validatePersonaTomlDraft(
  rawToml: string,
  existingPersonas: readonly DiscussionPersonaItem[],
): PersonaTomlValidationResult {
  const boundsError = validateRawTomlBounds(rawToml);
  if (boundsError !== null) {
    return { ok: false, error: boundsError };
  }
  const parsed = parsePersonaTomlStructure(rawToml);
  if ('error' in parsed) {
    return { ok: false, error: parsed.error };
  }
  const header = validatePersonaHeader(parsed, existingPersonas);
  if ('error' in header) {
    return { ok: false, error: header.error };
  }
  return buildRoleScopedPreview(header, parsed);
}
