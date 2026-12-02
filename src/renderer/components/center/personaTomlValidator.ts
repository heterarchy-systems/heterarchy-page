import type { DiscussionPersonaItem, DiscussionPersonaRoleScope } from '../../api/types';
import {
  findBenchmarkModelByIdOrName,
  formatNativeEffectTitle,
  isRetiredBenchmarkModelId,
} from '../../config/modelCatalog';
import type { enDiscussionSetup } from '../../i18n/resources/en/discussionSetup';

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

const VALID_DEFAULT_PROVIDERS: ReadonlySet<string> = new Set(['codex', 'agy', 'claude']);

const VALID_DEFAULT_EFFECTS: ReadonlySet<string> = new Set([
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'ultra',
  'extra',
  'max',
  'flash',
]);

const ALLOWED_ROOT_KEYS: ReadonlySet<string> = new Set([
  'schema_version',
  'id',
  'display_name',
  'description',
  'role_scope',
  'categories',
  'instructions',
  'default_profile',
  'default_provider',
  'default_model',
  'default_effect',
]);

const ALLOWED_SEAT_KEYS: ReadonlySet<string> = new Set([
  'a',
  'moderator',
  'b',
  'extra_debaters',
]);

const ALLOWED_PACK_DEFAULT_KEYS: ReadonlySet<string> = new Set([
  'moderator_prompt_id',
  'max_rounds',
  'enable_web_search',
]);

const ALLOWED_SEAT_CONFIG_KEYS: ReadonlySet<string> = new Set([
  'seat',
  'persona_id',
  'profile_id',
  'provider',
  'model_id',
  'effect',
  'attached_skills',
  'assistant_count',
  'assistant_provider',
  'assistant_model_id',
  'assistant_effect',
  'assistant_skills',
]);

const PERSONA_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Translatable validator message: the caller renders it with `t(message.key, { replace: message.params })`. */
export interface PersonaTomlMessage {
  readonly key: `discussionSetup.toml.${keyof typeof enDiscussionSetup.toml}`;
  readonly params: Readonly<Record<string, string>>;
}

function tomlMessage(
  name: keyof typeof enDiscussionSetup.toml,
  params: Readonly<Record<string, string>> = {},
): PersonaTomlMessage {
  return { key: `discussionSetup.toml.${name}`, params };
}

export interface PersonaDraftPreview {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly roleScope: DiscussionPersonaRoleScope;
  readonly categories: readonly string[];
  readonly summaryDetail: PersonaTomlMessage;
  readonly bindingSummary?: PersonaTomlMessage | null | undefined;
}

export type PersonaTomlValidationResult =
  | { readonly ok: true; readonly preview: PersonaDraftPreview }
  | { readonly ok: false; readonly error: PersonaTomlMessage };

interface ParsedTomlFields {
  readonly root: Map<string, string>;
  readonly seats: Map<string, string>;
  readonly hasSeatsSection: boolean;
  readonly hasPackPresetSections: boolean;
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
): { readonly value: string; readonly nextIndex: number } | { readonly error: PersonaTomlMessage } {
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
  return { error: tomlMessage('unclosedMultiline', { quote }) };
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

type TomlSectionKind = 'root' | 'seats' | 'pack_defaults' | 'seat_configs';

function parseSectionHeader(trimmed: string): TomlSectionKind | null {
  if (trimmed === '[seats]') return 'seats';
  if (trimmed === '[pack_defaults]') return 'pack_defaults';
  if (trimmed === '[[seat_configs]]') return 'seat_configs';
  return null;
}

function allowedKeysForSection(section: TomlSectionKind): ReadonlySet<string> {
  if (section === 'seats') return ALLOWED_SEAT_KEYS;
  if (section === 'pack_defaults') return ALLOWED_PACK_DEFAULT_KEYS;
  if (section === 'seat_configs') return ALLOWED_SEAT_CONFIG_KEYS;
  return ALLOWED_ROOT_KEYS;
}

function selectSectionTargetMap(
  section: TomlSectionKind,
  maps: {
    readonly root: Map<string, string>;
    readonly seats: Map<string, string>;
    readonly packDefaults: Map<string, string>;
    readonly currentSeatConfig: Map<string, string>;
  },
): Map<string, string> {
  if (section === 'seats') return maps.seats;
  if (section === 'pack_defaults') return maps.packDefaults;
  if (section === 'seat_configs') return maps.currentSeatConfig;
  return maps.root;
}

function parsePersonaTomlStructure(source: string): ParsedTomlFields | { readonly error: PersonaTomlMessage } {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const root = new Map<string, string>();
  const seats = new Map<string, string>();
  const packDefaults = new Map<string, string>();
  let currentSeatConfig = new Map<string, string>();
  let section: TomlSectionKind = 'root';
  let hasSeatsSection = false;
  let hasPackPresetSections = false;
  let index = 0;

  while (index < lines.length) {
    const trimmed = (lines[index] ?? '').trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      index += 1;
      continue;
    }
    if (trimmed.startsWith('[')) {
      const nextSection = parseSectionHeader(trimmed);
      if (nextSection === null) {
        return { error: tomlMessage('unsupportedSection', { section: trimmed }) };
      }
      section = nextSection;
      hasSeatsSection = hasSeatsSection || nextSection === 'seats';
      hasPackPresetSections =
        hasPackPresetSections || nextSection === 'pack_defaults' || nextSection === 'seat_configs';
      if (nextSection === 'seat_configs') {
        currentSeatConfig = new Map<string, string>();
      }
      index += 1;
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      return { error: tomlMessage('syntaxError', { line: String(index + 1) }) };
    }
    const key = trimmed.slice(0, eqIndex).trim();
    const targetMap = selectSectionTargetMap(section, {
      root,
      seats,
      packDefaults,
      currentSeatConfig,
    });
    if (!allowedKeysForSection(section).has(key)) {
      return { error: tomlMessage('unknownField', { key }) };
    }
    if (targetMap.has(key)) {
      return { error: tomlMessage('duplicateField', { key }) };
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

  return { root, seats, hasSeatsSection, hasPackPresetSections };
}

function unquoteScalar(raw: string, fieldName: string): { readonly value: string } | { readonly error: PersonaTomlMessage } {
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
  ) {
    const inner = raw.slice(1, -1);
    return { value: raw.startsWith('"') ? unescapeBasicString(inner).trim() : inner.trim() };
  }
  return { error: tomlMessage('mustBeQuoted', { field: fieldName }) };
}

function parseCategoriesField(raw: string | undefined): { readonly values: readonly string[] } | { readonly error: PersonaTomlMessage } {
  if (raw === undefined) {
    return { values: [] };
  }
  if (!raw.startsWith('[') || !raw.endsWith(']')) {
    return { error: tomlMessage('categoriesArray') };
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
): { readonly value: string } | { readonly error: PersonaTomlMessage } {
  const raw = root.get(key);
  if (raw === undefined) {
    return { error: tomlMessage('requiredMissing', { key }) };
  }
  if (!raw.startsWith('"') && !raw.startsWith("'")) {
    return { value: raw.trim() };
  }
  const parsed = unquoteScalar(raw, key);
  if ('error' in parsed) {
    return parsed;
  }
  if (parsed.value.length === 0 || parsed.value.length > maxLength) {
    return { error: tomlMessage('lengthRange', { key, max: String(maxLength) }) };
  }
  return parsed;
}

interface ValidatedPersonaHeader {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly roleScope: DiscussionPersonaRoleScope;
  readonly categories: readonly string[];
  readonly bindingSummary: PersonaTomlMessage | null;
}

function readOptionalBoundedScalar(
  root: Map<string, string>,
  key: string,
  maxLength: number,
): { readonly value: string | null } | { readonly error: PersonaTomlMessage } {
  const raw = root.get(key);
  if (raw === undefined) {
    return { value: null };
  }
  const parsed = unquoteScalar(raw, key);
  if ('error' in parsed) {
    return parsed;
  }
  if (parsed.value.length === 0 || parsed.value.length > maxLength) {
    return { error: tomlMessage('lengthRange', { key, max: String(maxLength) }) };
  }
  return { value: parsed.value };
}

function validateDirectModelSpec(
  defaultModel: string,
  defaultProvider: string | null,
  defaultEffect: string | null,
): { readonly bindingSummary: PersonaTomlMessage } | { readonly error: PersonaTomlMessage } {
  if (isRetiredBenchmarkModelId(defaultModel)) {
    return { error: tomlMessage('bindingRetiredModel', { model: defaultModel }) };
  }
  const matched = findBenchmarkModelByIdOrName(defaultModel);
  if (defaultProvider !== null && matched !== undefined && matched.provider !== defaultProvider) {
    return {
      error: tomlMessage('bindingProviderMismatch', {
        model: defaultModel,
        provider: defaultProvider,
      }),
    };
  }
  const model = matched?.displayName ?? defaultModel;
  return {
    bindingSummary:
      defaultEffect !== null
        ? tomlMessage('bindingModelWithEffect', { model, effect: formatNativeEffectTitle(defaultEffect) })
        : tomlMessage('bindingModel', { model }),
  };
}

function validateDefaultModelBinding(
  root: Map<string, string>,
): { readonly bindingSummary: PersonaTomlMessage | null } | { readonly error: PersonaTomlMessage } {
  const profileRes = readOptionalBoundedScalar(root, 'default_profile', 128);
  if ('error' in profileRes) return profileRes;
  const providerRes = readOptionalBoundedScalar(root, 'default_provider', 32);
  if ('error' in providerRes) return providerRes;
  const modelRes = readOptionalBoundedScalar(root, 'default_model', 128);
  if ('error' in modelRes) return modelRes;
  const effectRes = readOptionalBoundedScalar(root, 'default_effect', 64);
  if ('error' in effectRes) return effectRes;

  const defaultProfile = profileRes.value;
  const defaultProvider = providerRes.value;
  const defaultModel = modelRes.value;
  const defaultEffect = effectRes.value;

  if (defaultProfile !== null && defaultModel !== null) {
    return { error: tomlMessage('bindingConflict') };
  }
  if ((defaultProvider !== null || defaultEffect !== null) && defaultModel === null) {
    return { error: tomlMessage('bindingOrphanMeta') };
  }
  if (defaultProvider !== null && !VALID_DEFAULT_PROVIDERS.has(defaultProvider)) {
    return { error: tomlMessage('bindingInvalidProvider') };
  }
  if (defaultEffect !== null && !VALID_DEFAULT_EFFECTS.has(defaultEffect.toLowerCase())) {
    return { error: tomlMessage('bindingInvalidEffect') };
  }
  if (defaultModel !== null) {
    return validateDirectModelSpec(defaultModel, defaultProvider, defaultEffect);
  }
  return {
    bindingSummary:
      defaultProfile !== null ? tomlMessage('bindingProfile', { profile: defaultProfile }) : null,
  };
}

function validateRawTomlBounds(rawToml: string): PersonaTomlMessage | null {
  if (rawToml.trim().length === 0) {
    return tomlMessage('empty');
  }
  if (rawToml.includes('\0')) {
    return tomlMessage('nulChar');
  }
  if (new TextEncoder().encode(rawToml).byteLength > MAX_PERSONA_TOML_BYTES) {
    return tomlMessage('tooLarge');
  }
  return null;
}

function validatePersonaHeader(
  parsed: ParsedTomlFields,
  existingPersonas: readonly DiscussionPersonaItem[],
): ValidatedPersonaHeader | { readonly error: PersonaTomlMessage } {
  if (parsed.root.get('schema_version') !== '1') {
    return { error: tomlMessage('schemaVersion') };
  }
  const idRes = unquoteScalar(parsed.root.get('id') ?? '', 'id');
  if ('error' in idRes || !PERSONA_ID_PATTERN.test(idRes.value)) {
    return { error: tomlMessage('idFormat') };
  }
  if (existingPersonas.some((item) => item.personaId === idRes.value)) {
    return { error: tomlMessage('idTaken', { id: idRes.value }) };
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
    return { error: tomlMessage('roleScope') };
  }
  const categoriesRes = parseCategoriesField(parsed.root.get('categories'));
  if ('error' in categoriesRes) {
    return categoriesRes;
  }
  const bindingRes = validateDefaultModelBinding(parsed.root);
  if ('error' in bindingRes) {
    return bindingRes;
  }
  return {
    id: idRes.value,
    displayName: nameRes.value,
    description: descRes.value,
    roleScope: scopeRes.value as DiscussionPersonaRoleScope,
    categories: categoriesRes.values,
    bindingSummary: bindingRes.bindingSummary,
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
      return { ok: false, error: tomlMessage('seatsRequired') };
    }
    return {
      ok: true,
      preview: { ...header, summaryDetail: tomlMessage('seatsConfirmed') },
    };
  }
  if (parsed.hasPackPresetSections) {
    return {
      ok: false,
      error: tomlMessage('unsupportedSection', { section: '[pack_defaults]/[[seat_configs]]' }),
    };
  }
  const trimmedInstructions = readSingleInstructions(parsed.root).trim();
  if (trimmedInstructions.length === 0) {
    return { ok: false, error: tomlMessage('instructionsRequired') };
  }
  return {
    ok: true,
    preview: {
      ...header,
      summaryDetail: tomlMessage('instructionsConfirmed', {
        chars: String(trimmedInstructions.length),
      }),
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
