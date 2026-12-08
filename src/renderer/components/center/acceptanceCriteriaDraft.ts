import {
  ACCEPTANCE_CRITERIA_MAX_COUNT,
  ACCEPTANCE_CRITERION_ID_MAX_LENGTH,
  findCriterionIdIssue,
  findCriterionTextIssue,
  type AcceptanceCriterionIdIssue,
  type AcceptanceCriterionTextIssue,
} from '../../api/dagRunAcceptanceCriteria';
import type { DagRunLaunchAcceptance } from '../../api/types';
import type { ComposerSubmitMeta } from './composerDocumentAttachments';

type ComposerSubmit = (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>;

/** One editable criterion row. `idEdited` stops the ID from following the text once the user types one. */
export interface AcceptanceCriterionDraftRow {
  readonly key: string;
  readonly id: string;
  readonly idEdited: boolean;
  readonly text: string;
}

export interface AcceptanceCriteriaDraft {
  readonly rows: readonly AcceptanceCriterionDraftRow[];
  readonly captureBaseline: boolean;
  readonly nextKey: number;
}

export interface AcceptanceCriterionRowIssues {
  readonly idIssue: AcceptanceCriterionIdIssue | null;
  readonly textIssue: AcceptanceCriterionTextIssue | null;
}

export type AcceptanceDraftResolution =
  | { readonly kind: 'none' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'ready'; readonly acceptance: DagRunLaunchAcceptance };

export interface AcceptanceDraftEvaluation {
  readonly issuesByKey: ReadonlyMap<string, AcceptanceCriterionRowIssues>;
  readonly filledCount: number;
  readonly resolution: AcceptanceDraftResolution;
}

export const EMPTY_ACCEPTANCE_CRITERIA_DRAFT: AcceptanceCriteriaDraft = {
  rows: [],
  captureBaseline: false,
  nextKey: 1,
};

const FALLBACK_ID_ROOT = 'criterion';

function isBlankRow(row: AcceptanceCriterionDraftRow): boolean {
  return row.text.trim().length === 0 && row.id.trim().length === 0;
}

function slugifyCriterionText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, ACCEPTANCE_CRITERION_ID_MAX_LENGTH)
    .replace(/-+$/, '');
}

/** Suggests a short, unique, contract-valid ID from the criterion text; empty text suggests nothing. */
export function suggestCriterionId(text: string, takenIds: ReadonlySet<string>): string {
  if (text.trim().length === 0) return '';
  const slug = slugifyCriterionText(text);
  if (slug.length > 0 && !takenIds.has(slug)) return slug;
  const root = slug.length > 0 ? slug : FALLBACK_ID_ROOT;
  for (let n = slug.length > 0 ? 2 : 1; ; n += 1) {
    const suffix = `-${String(n)}`;
    const head = root.slice(0, ACCEPTANCE_CRITERION_ID_MAX_LENGTH - suffix.length).replace(/-+$/, '');
    const candidate = `${head}${suffix}`;
    if (!takenIds.has(candidate)) return candidate;
  }
}

function otherIds(draft: AcceptanceCriteriaDraft, key: string): ReadonlySet<string> {
  return new Set(draft.rows.filter((row) => row.key !== key).map((row) => row.id));
}

function withRows(
  draft: AcceptanceCriteriaDraft,
  rows: readonly AcceptanceCriterionDraftRow[],
): AcceptanceCriteriaDraft {
  const hasFilled = rows.some((row) => !isBlankRow(row));
  return { ...draft, rows, captureBaseline: draft.captureBaseline && hasFilled };
}

export function addCriterionRow(draft: AcceptanceCriteriaDraft): AcceptanceCriteriaDraft {
  if (draft.rows.length >= ACCEPTANCE_CRITERIA_MAX_COUNT) return draft;
  const row: AcceptanceCriterionDraftRow = {
    key: `criterion-row-${String(draft.nextKey)}`,
    id: '',
    idEdited: false,
    text: '',
  };
  return { ...draft, rows: [...draft.rows, row], nextKey: draft.nextKey + 1 };
}

export function removeCriterionRow(
  draft: AcceptanceCriteriaDraft,
  key: string,
): AcceptanceCriteriaDraft {
  return withRows(
    draft,
    draft.rows.filter((row) => row.key !== key),
  );
}

export function updateCriterionText(
  draft: AcceptanceCriteriaDraft,
  key: string,
  text: string,
): AcceptanceCriteriaDraft {
  const taken = otherIds(draft, key);
  return withRows(
    draft,
    draft.rows.map((row) =>
      row.key !== key
        ? row
        : { ...row, text, id: row.idEdited ? row.id : suggestCriterionId(text, taken) },
    ),
  );
}

export function updateCriterionId(
  draft: AcceptanceCriteriaDraft,
  key: string,
  id: string,
): AcceptanceCriteriaDraft {
  const nextId = id.trim().toLowerCase();
  return withRows(
    draft,
    draft.rows.map((row) =>
      row.key !== key ? row : { ...row, id: nextId, idEdited: nextId.length > 0 },
    ),
  );
}

export function setCaptureBaseline(
  draft: AcceptanceCriteriaDraft,
  captureBaseline: boolean,
): AcceptanceCriteriaDraft {
  return { ...draft, captureBaseline: captureBaseline && draft.rows.some((row) => !isBlankRow(row)) };
}

/**
 * Validates every filled row against the frozen launch limits. Blank rows are ignored, so an editor
 * the user opened but left empty launches exactly like one that was never opened.
 */
export function evaluateAcceptanceDraft(draft: AcceptanceCriteriaDraft): AcceptanceDraftEvaluation {
  const issuesByKey = new Map<string, AcceptanceCriterionRowIssues>();
  const seenIds = new Set<string>();
  const criteria: { readonly id: string; readonly text: string }[] = [];
  let hasIssue = false;
  for (const row of draft.rows) {
    if (isBlankRow(row)) continue;
    const text = row.text.trim();
    const issues: AcceptanceCriterionRowIssues = {
      idIssue: findCriterionIdIssue(row.id, seenIds),
      textIssue: findCriterionTextIssue(text),
    };
    seenIds.add(row.id);
    issuesByKey.set(row.key, issues);
    hasIssue = hasIssue || issues.idIssue !== null || issues.textIssue !== null;
    criteria.push({ id: row.id, text });
  }
  const resolution: AcceptanceDraftResolution = hasIssue
    ? { kind: 'invalid' }
    : criteria.length === 0
      ? { kind: 'none' }
      : { kind: 'ready', acceptance: { criteria, captureBaseline: draft.captureBaseline } };
  return { issuesByKey, filledCount: criteria.length, resolution };
}

/** Launch payload for a resolved draft; `undefined` keeps the launch request unchanged. */
export function draftLaunchAcceptance(
  resolution: AcceptanceDraftResolution,
): DagRunLaunchAcceptance | undefined {
  return resolution.kind === 'ready' ? resolution.acceptance : undefined;
}

/**
 * Attaches resolved launch acceptance to the composer submit meta. `onApplied` runs only when the
 * submit actually happens (not when an attachment upload aborts it), so the draft clears with the prompt.
 */
export function withLaunchAcceptanceMeta(
  submit: ComposerSubmit,
  launchAcceptance: DagRunLaunchAcceptance | undefined,
  onApplied: () => void,
): ComposerSubmit {
  if (launchAcceptance === undefined) return submit;
  return async (overridePromptText?: string, meta?: ComposerSubmitMeta): Promise<void> => {
    onApplied();
    await submit(overridePromptText, { ...meta, launchAcceptance });
  };
}
