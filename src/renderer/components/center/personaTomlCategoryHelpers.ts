import {
  escapeTomlBasicString,
  readTopLevelTomlValue,
  rewriteTopLevelTomlKeys,
  splitTomlArrayItems,
  unquoteTomlString,
} from './personaTomlLineScanner';

const MAX_PERSONA_CATEGORIES = 8;
const CATEGORY_KEYS: ReadonlySet<string> = new Set(['categories']);
/** `categories` sits above default model bindings and `instructions`. */
const CATEGORY_ANCHOR_KEYS: ReadonlySet<string> = new Set([
  'default_profile',
  'default_provider',
  'default_model',
  'default_effect',
  'instructions',
]);

/**
 * Reads top-level `categories = ["..."]` entries from a persona TOML draft while safely
 * ignoring multiline string bodies (`instructions`) and `[seats]`/`[[seat_configs]]` sections.
 * Tolerates in-progress (invalid) drafts by returning only the parseable string items.
 */
export function readPersonaCategoriesFromToml(tomlContent: string): readonly string[] {
  const raw = readTopLevelTomlValue(tomlContent, 'categories');
  if (raw === undefined || !raw.startsWith('[') || !raw.endsWith(']')) {
    return [];
  }
  return splitTomlArrayItems(raw.slice(1, -1))
    .map((item) => unquoteTomlString(item))
    .filter((item): item is string => item !== null && item.length > 0)
    .slice(0, MAX_PERSONA_CATEGORIES);
}

/**
 * Updates or inserts the top-level `categories = ["..."]` field cleanly above default bindings
 * and `instructions` without touching multiline string bodies or lower sections. An empty
 * category removes the field.
 */
export function applyPersonaCategoryToToml(tomlContent: string, category: string): string {
  const trimmedCategory = category.trim();
  const replacement =
    trimmedCategory.length > 0
      ? [`categories = ["${escapeTomlBasicString(trimmedCategory).trim()}"]`]
      : [];
  return rewriteTopLevelTomlKeys(tomlContent, CATEGORY_KEYS, replacement, CATEGORY_ANCHOR_KEYS);
}
