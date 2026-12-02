import type { SkillPackageItem } from '../../api/types';
import type { WorkspaceSkillView } from '../types/uiModels';
import {
  formatDiscussionSkillInput,
  normalizeDiscussionSkillList,
  parseDiscussionSkillInput,
} from './discussionAssistantConfig';

export interface ActiveSkillToken {
  readonly start: number;
  readonly end: number;
  readonly rawToken: string;
  readonly query: string;
  readonly hasExplicitTrigger: boolean;
}

export type SkillAutocompleteItem =
  | {
      readonly kind: 'package';
      readonly key: string;
      readonly pkg: SkillPackageItem;
    }
  | {
      readonly kind: 'skill';
      readonly key: string;
      readonly skill: WorkspaceSkillView;
    };

export interface AppliedSkillSelection {
  readonly nextText: string;
  readonly nextCaret: number;
  readonly nextSkills: readonly string[];
}

function isTokenBoundaryChar(ch: string | undefined): boolean {
  return ch === undefined || /[\s,]/.test(ch);
}

/**
 * Finds the active non-whitespace/non-comma token touching the textarea caret.
 * Supports `$query`, `/query`, and bare `query` tokens.
 */
export function detectActiveSkillToken(text: string, caret: number): ActiveSkillToken | null {
  const safeCaret = Math.max(0, Math.min(caret, text.length));
  let start = safeCaret;
  while (start > 0 && !isTokenBoundaryChar(text[start - 1])) {
    start -= 1;
  }
  let end = safeCaret;
  while (end < text.length && !isTokenBoundaryChar(text[end])) {
    end += 1;
  }
  if (start === end) {
    return null;
  }
  const rawToken = text.slice(start, end);
  const hasExplicitTrigger = rawToken.startsWith('$') || rawToken.startsWith('/');
  const query = hasExplicitTrigger ? rawToken.slice(1) : rawToken;
  return {
    start,
    end,
    rawToken,
    query,
    hasExplicitTrigger,
  };
}

function matchesPackage(pkg: SkillPackageItem, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) {
    return true;
  }
  return (
    pkg.packageId.toLowerCase().includes(normalizedQuery) ||
    pkg.displayName.toLowerCase().includes(normalizedQuery) ||
    pkg.description.toLowerCase().includes(normalizedQuery) ||
    pkg.skillIds.some((skillId) => skillId.toLowerCase().includes(normalizedQuery))
  );
}

function matchesSkill(skill: WorkspaceSkillView, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) {
    return true;
  }
  return (
    skill.id.toLowerCase().includes(normalizedQuery) ||
    skill.name.toLowerCase().includes(normalizedQuery) ||
    skill.description.toLowerCase().includes(normalizedQuery)
  );
}

/**
 * Filters and orders skill packages and individual skills for autocomplete.
 * Exact/prefix ID matches are prioritized ahead of general substring matches.
 */
export function filterSkillAutocompleteItems(
  availableSkills: readonly WorkspaceSkillView[],
  skillPackages: readonly SkillPackageItem[],
  query: string,
): readonly SkillAutocompleteItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  const matchingPackages: SkillAutocompleteItem[] = skillPackages
    .filter((pkg) => matchesPackage(pkg, normalizedQuery))
    .map((pkg) => ({
      kind: 'package',
      key: `pkg:${pkg.packageId}`,
      pkg,
    }));

  const matchedSkills = availableSkills.filter((skill) => matchesSkill(skill, normalizedQuery));
  const orderedSkills =
    normalizedQuery.length === 0
      ? matchedSkills
      : [
          ...matchedSkills.filter((skill) => skill.id.toLowerCase().startsWith(normalizedQuery)),
          ...matchedSkills.filter((skill) => !skill.id.toLowerCase().startsWith(normalizedQuery)),
        ];

  const matchingSkillItems: SkillAutocompleteItem[] = orderedSkills.map((skill) => ({
    kind: 'skill',
    key: `skill:${skill.id}`,
    skill,
  }));

  return [...matchingPackages, ...matchingSkillItems];
}

/**
 * Replaces the active partial token at the caret (when typing) or appends new skills
 * (when browsing via `+ 스킬 선택`) while preventing duplicate skill entries.
 */
export function applySkillSelectionToText(
  rawText: string,
  activeToken: ActiveSkillToken | null,
  selectedSkillIds: readonly string[],
  replaceActiveToken: boolean,
): AppliedSkillSelection {
  const cleanIds = normalizeDiscussionSkillList(selectedSkillIds);
  if (cleanIds.length === 0) {
    return {
      nextText: rawText,
      nextCaret: rawText.length,
      nextSkills: parseDiscussionSkillInput(rawText),
    };
  }

  if (replaceActiveToken && activeToken !== null) {
    const before = rawText.slice(0, activeToken.start);
    const after = rawText.slice(activeToken.end);
    const existingOutside = new Set([
      ...parseDiscussionSkillInput(before),
      ...parseDiscussionSkillInput(after),
    ]);
    const freshIds = cleanIds.filter((id) => !existingOutside.has(id));

    if (freshIds.length === 0) {
      const collapsed = `${before.trimEnd()}${after.trimStart().length > 0 ? ` ${after.trimStart()}` : ''}`;
      const nextText = collapsed.length > 0 ? `${collapsed} ` : '';
      return {
        nextText,
        nextCaret: nextText.length,
        nextSkills: parseDiscussionSkillInput(nextText),
      };
    }

    const inserted = freshIds.map((id) => `$${id}`).join(' ');
    const needsSpaceBefore = before.length > 0 && !/\s$/.test(before);
    const needsSpaceAfter = after.length === 0 || !/^\s/.test(after);
    const prefix = needsSpaceBefore ? `${before} ` : before;
    const suffix = needsSpaceAfter ? ` ${after}` : after;
    const nextText = `${prefix}${inserted}${suffix}`;
    const nextCaret = prefix.length + inserted.length + (needsSpaceAfter ? 1 : 0);

    return {
      nextText,
      nextCaret,
      nextSkills: parseDiscussionSkillInput(nextText),
    };
  }

  const existing = parseDiscussionSkillInput(rawText);
  const merged = normalizeDiscussionSkillList([...existing, ...cleanIds]);
  const formatted = formatDiscussionSkillInput(merged);
  const nextText = formatted.length > 0 ? `${formatted} ` : '';
  return {
    nextText,
    nextCaret: nextText.length,
    nextSkills: merged,
  };
}
