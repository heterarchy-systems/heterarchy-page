import { i18n } from '../../i18n';

export interface ExistingProjectSummary {
  readonly workspaceId: string;
  readonly displayName: string;
  readonly locator: string;
  readonly relativeRoot?: string | undefined;
  readonly isLocalDraft?: boolean | undefined;
}

export interface ProjectDuplicateCandidate {
  readonly displayName: string;
  readonly hostPath: string;
}

export type ProjectDuplicateKind = 'path' | 'name';

export interface ProjectDuplicateMatch {
  readonly kind: ProjectDuplicateKind;
  readonly existing: ExistingProjectSummary;
  readonly message: string;
}

/**
 * Normalizes a local filesystem path or workspace locator for deterministic duplicate detection.
 * - Converts backslashes to forward slashes
 * - Collapses redundant `/` and `/./` segments
 * - Trims trailing slashes (preserving root `/`)
 */
export function normalizeProjectPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, '/');
  if (trimmed.length === 0) {
    return '';
  }
  const collapsed = trimmed.replace(/\/{2,}/g, '/').replace(/\/(?:\.\/)+/g, '/');
  if (collapsed === '/') {
    return '/';
  }
  return collapsed.replace(/\/+$/, '');
}

/** Normalizes a project display name for case- and whitespace-insensitive uniqueness checks. */
export function normalizeProjectName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/** Infers a project display name from a local folder path. */
export function inferProjectDisplayName(hostPath: string): string {
  const normalized = normalizeProjectPath(hostPath);
  if (normalized.length === 0 || normalized === '/') {
    return '';
  }
  const segments = normalized.split('/');
  const last = segments.at(-1);
  return last !== undefined && last.length > 0 ? last : '';
}

/**
 * Checks whether a candidate project duplicates an existing project by normalized path/locator
 * or by normalized display name. Path duplication is checked first so exact-folder re-adds
 * always surface the clearer path message.
 */
export function findDuplicateProject(
  existingProjects: readonly ExistingProjectSummary[],
  candidate: ProjectDuplicateCandidate,
): ProjectDuplicateMatch | null {
  const candidatePath = normalizeProjectPath(candidate.hostPath);
  const candidateName = normalizeProjectName(
    candidate.displayName.trim().length > 0
      ? candidate.displayName
      : inferProjectDisplayName(candidate.hostPath),
  );

  if (candidatePath.length > 0) {
    for (const existing of existingProjects) {
      const existingLocator = normalizeProjectPath(existing.locator);
      const existingRelativeRoot =
        existing.relativeRoot !== undefined ? normalizeProjectPath(existing.relativeRoot) : '';
      const pathMatches =
        (existingLocator.length > 0 && existingLocator === candidatePath) ||
        (existingRelativeRoot.length > 0 &&
          existingRelativeRoot !== '.' &&
          existingRelativeRoot === candidatePath);

      if (pathMatches) {
        return {
          kind: 'path',
          existing,
          message: i18n.t('projects.duplicatePath', { name: existing.displayName }),
        };
      }
    }
  }

  if (candidateName.length > 0) {
    for (const existing of existingProjects) {
      if (normalizeProjectName(existing.displayName) === candidateName) {
        return {
          kind: 'name',
          existing,
          message: i18n.t('projects.duplicateName', { name: existing.displayName }),
        };
      }
    }
  }

  return null;
}

/**
 * Deduplicates merged workspace records so server workspaces and local drafts never render
 * duplicate entries for the same `workspaceId`, normalized `locator`, or (for drafts) an
 * already-existing project `displayName`.
 */
export function deduplicateWorkspaceRecords<
  T extends {
    readonly workspaceId: string;
    readonly displayName: string;
    readonly locator: string;
    readonly isLocalDraft?: boolean | undefined;
  },
>(records: readonly T[]): readonly T[] {
  const seenIds = new Set<string>();
  const seenLocators = new Set<string>();
  const seenServerNames = new Set<string>();
  const result: T[] = [];

  // Pass 1: preserve non-draft server workspaces first (dedup by workspaceId and normalized locator)
  for (const rec of records) {
    if (rec.isLocalDraft === true) {
      continue;
    }
    const normLocator = normalizeProjectPath(rec.locator);
    if (seenIds.has(rec.workspaceId)) {
      continue;
    }
    if (normLocator.length > 0 && seenLocators.has(normLocator)) {
      continue;
    }
    seenIds.add(rec.workspaceId);
    if (normLocator.length > 0) {
      seenLocators.add(normLocator);
    }
    const normName = normalizeProjectName(rec.displayName);
    if (normName.length > 0) {
      seenServerNames.add(normName);
    }
    result.push(rec);
  }

  // Pass 2: include local drafts only if neither ID, path/locator, nor name duplicates an existing project
  const seenDraftNames = new Set<string>();
  for (const rec of records) {
    if (rec.isLocalDraft !== true) {
      continue;
    }
    const normLocator = normalizeProjectPath(rec.locator);
    const normName = normalizeProjectName(rec.displayName);
    if (seenIds.has(rec.workspaceId)) {
      continue;
    }
    if (normLocator.length > 0 && seenLocators.has(normLocator)) {
      continue;
    }
    if (normName.length > 0 && (seenServerNames.has(normName) || seenDraftNames.has(normName))) {
      continue;
    }
    seenIds.add(rec.workspaceId);
    if (normLocator.length > 0) {
      seenLocators.add(normLocator);
    }
    if (normName.length > 0) {
      seenDraftNames.add(normName);
    }
    result.push(rec);
  }

  return result;
}
