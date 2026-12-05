import type { DiscussionPersonaItem, DiscussionPersonaRoleScope } from '../../api/types';
import { getModelCatalogSnapshot, type ModelCatalogSnapshot } from '../../config/modelCatalog';
import {
  splitTomlArrayItems,
  stripTomlInlineComment,
  unescapeTomlBasicString,
} from './personaTomlLineScanner';
import {
  tomlMessage,
  unquoteScalar,
  validateDefaultModelBinding,
  validateSeatConfigEffects,
  type PersonaTomlMessage,
} from './personaTomlModelValidation';

export type { PersonaTomlMessage };

export const MAX_PERSONA_TOML_BYTES = 32 * 1024;

const ROLE_SCOPE_BY_NAME: Readonly<Record<string, DiscussionPersonaRoleScope>> = {
  any: 'any',
  debater: 'debater',
  moderator: 'moderator',
  a: 'a',
  b: 'b',
  c: 'c',
  d: 'd',
  e: 'e',
  triad: 'triad',
  pack: 'pack',
};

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
  'c',
  'd',
  'e',
  'extra_debaters',
]);

const ALLOWED_PACK_DEFAULT_KEYS: ReadonlySet<string> = new Set([
  'moderator_prompt_id',
  'max_rounds',
  'enable_web_search',
  'round1_mode',
]);

const MAX_ROUNDTABLE_SEAT_CONFIGS = 6;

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
  readonly packDefaults: Map<string, string>;
  readonly seatConfigs: readonly ReadonlyMap<string, string>[];
  readonly hasSeatsSection: boolean;
  readonly hasPackPresetSections: boolean;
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
      value: quote === '"""' ? unescapeTomlBasicString(rawValue) : rawValue,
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
        value: quote === '"""' ? unescapeTomlBasicString(joined) : joined,
        nextIndex: idx + 1,
      };
    }
    chunks.push(line);
  }
  return { error: tomlMessage('unclosedMultiline', { quote }) };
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
  const seatConfigs: Map<string, string>[] = [];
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
        seatConfigs.push(currentSeatConfig);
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
    targetMap.set(key, stripTomlInlineComment(rhs));
    index += 1;
  }

  return { root, seats, packDefaults, seatConfigs, hasSeatsSection, hasPackPresetSections };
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
  const items = splitTomlArrayItems(body);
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
  catalog: ModelCatalogSnapshot,
  editingPersonaId?: string | null,
): ValidatedPersonaHeader | { readonly error: PersonaTomlMessage } {
  if (parsed.root.get('schema_version') !== '1') {
    return { error: tomlMessage('schemaVersion') };
  }
  const idRes = unquoteScalar(parsed.root.get('id') ?? '', 'id');
  if ('error' in idRes || !PERSONA_ID_PATTERN.test(idRes.value)) {
    return { error: tomlMessage('idFormat') };
  }
  const existingMatch = existingPersonas.find((item) => item.personaId === idRes.value);
  const allowedInPlaceEdit =
    existingMatch !== undefined &&
    !existingMatch.builtIn &&
    editingPersonaId !== undefined &&
    editingPersonaId !== null &&
    idRes.value === editingPersonaId;
  if (existingMatch !== undefined && !allowedInPlaceEdit) {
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
  if ('error' in scopeRes) {
    return { error: tomlMessage('roleScope') };
  }
  const roleScope = Object.hasOwn(ROLE_SCOPE_BY_NAME, scopeRes.value)
    ? ROLE_SCOPE_BY_NAME[scopeRes.value]
    : undefined;
  if (roleScope === undefined) {
    return { error: tomlMessage('roleScope') };
  }
  const categoriesRes = parseCategoriesField(parsed.root.get('categories'));
  if ('error' in categoriesRes) {
    return categoriesRes;
  }
  const bindingRes = validateDefaultModelBinding(parsed.root, catalog);
  if ('error' in bindingRes) {
    return bindingRes;
  }
  return {
    id: idRes.value,
    displayName: nameRes.value,
    description: descRes.value,
    roleScope,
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

function validatePackRound1ModeField(packDefaults: Map<string, string>): PersonaTomlMessage | null {
  const rawRound1Mode = packDefaults.get('round1_mode');
  if (rawRound1Mode === undefined) {
    return null;
  }
  const modeRes = unquoteScalar(rawRound1Mode, 'round1_mode');
  if ('error' in modeRes || (modeRes.value !== 'parallel' && modeRes.value !== 'sequential')) {
    return tomlMessage('invalidRound1Mode');
  }
  return null;
}

function validatePackSeatConfigEntries(
  parsed: ParsedTomlFields,
  activeSeats: ReadonlySet<string>,
): PersonaTomlMessage | null {
  const hasLegacyExtras = parsed.seats.has('extra_debaters');
  if (!hasLegacyExtras && parsed.seatConfigs.length > MAX_ROUNDTABLE_SEAT_CONFIGS) {
    return tomlMessage('tooManySeatConfigs', { max: String(MAX_ROUNDTABLE_SEAT_CONFIGS) });
  }
  const seenConfigSeats = new Set<string>();
  for (const cfg of parsed.seatConfigs) {
    const seatRaw = cfg.get('seat');
    if (seatRaw === undefined) {
      return tomlMessage('requiredMissing', { key: 'seat' });
    }
    const seatRes = unquoteScalar(seatRaw, 'seat');
    if ('error' in seatRes) {
      return seatRes.error;
    }
    const seatKey = seatRes.value;
    const isAllowed = activeSeats.has(seatKey) || (hasLegacyExtras && /^extra_[0-5]$/.test(seatKey));
    if (!isAllowed) {
      return tomlMessage('invalidSeatConfigSeat', { seat: seatKey });
    }
    if (seenConfigSeats.has(seatKey)) {
      return tomlMessage('duplicateSeatConfig', { seat: seatKey });
    }
    seenConfigSeats.add(seatKey);
  }
  return null;
}

function validatePackSeatsAndDefaults(
  parsed: ParsedTomlFields,
): { readonly activeSeats: ReadonlySet<string> } | { readonly error: PersonaTomlMessage } {
  const hasCoreSeats =
    parsed.hasSeatsSection &&
    readSeatField(parsed.seats, 'a').length > 0 &&
    readSeatField(parsed.seats, 'moderator').length > 0 &&
    readSeatField(parsed.seats, 'b').length > 0;
  if (!hasCoreSeats) {
    return { error: tomlMessage('seatsRequired') };
  }
  const hasC = readSeatField(parsed.seats, 'c').length > 0;
  const hasD = readSeatField(parsed.seats, 'd').length > 0;
  const hasE = readSeatField(parsed.seats, 'e').length > 0;
  if ((hasD && !hasC) || (hasE && (!hasC || !hasD))) {
    return { error: tomlMessage('seatsContiguity') };
  }
  const round1Err = validatePackRound1ModeField(parsed.packDefaults);
  if (round1Err !== null) {
    return { error: round1Err };
  }
  const activeSeats = new Set<string>(['moderator', 'a', 'b']);
  if (hasC) activeSeats.add('c');
  if (hasD) activeSeats.add('d');
  if (hasE) activeSeats.add('e');
  const seatConfigsErr = validatePackSeatConfigEntries(parsed, activeSeats);
  if (seatConfigsErr !== null) {
    return { error: seatConfigsErr };
  }
  return { activeSeats };
}

function buildRoleScopedPreview(
  header: ValidatedPersonaHeader,
  parsed: ParsedTomlFields,
  catalog: ModelCatalogSnapshot,
): PersonaTomlValidationResult {
  if (header.roleScope === 'triad' || header.roleScope === 'pack') {
    const seatsResult = validatePackSeatsAndDefaults(parsed);
    if ('error' in seatsResult) {
      return { ok: false, error: seatsResult.error };
    }
    const seatEffectError = validateSeatConfigEffects(parsed.seatConfigs, catalog);
    if (seatEffectError !== null) {
      return { ok: false, error: seatEffectError };
    }
    const totalSeats = seatsResult.activeSeats.size;
    return {
      ok: true,
      preview: {
        ...header,
        summaryDetail:
          totalSeats > 3
            ? tomlMessage('seatsConfirmedMulti', {
                total: String(totalSeats),
                debaters: String(totalSeats - 1),
              })
            : tomlMessage('seatsConfirmed'),
      },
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
  editingPersonaId?: string | null,
): PersonaTomlValidationResult {
  const boundsError = validateRawTomlBounds(rawToml);
  if (boundsError !== null) {
    return { ok: false, error: boundsError };
  }
  const parsed = parsePersonaTomlStructure(rawToml);
  if ('error' in parsed) {
    return { ok: false, error: parsed.error };
  }
  const catalog = getModelCatalogSnapshot();
  const header = validatePersonaHeader(parsed, existingPersonas, catalog, editingPersonaId);
  if ('error' in header) {
    return { ok: false, error: header.error };
  }
  return buildRoleScopedPreview(header, parsed, catalog);
}
