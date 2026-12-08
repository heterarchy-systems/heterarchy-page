import {
  decodeArray,
  expectEnum,
  expectNullable,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import { i18n } from '../i18n';
import type {
  DagRunAcceptanceCriterion,
  DagRunAcceptanceCriterionInput,
  DagRunAcceptanceCriterionStatus,
  DagRunLaunchAcceptance,
} from './dagRunDriverTypes';

/** Frozen launch contract limits for DAG run acceptance criteria. */
export const ACCEPTANCE_CRITERIA_MAX_COUNT = 12;
export const ACCEPTANCE_CRITERION_ID_MAX_LENGTH = 32;
export const ACCEPTANCE_CRITERION_TEXT_MAX_LENGTH = 400;
const ACCEPTANCE_CRITERION_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
const LINE_BREAK_PATTERN = /[\r\n\u2028\u2029]/;

const ACCEPTANCE_CRITERION_STATUSES: readonly DagRunAcceptanceCriterionStatus[] = [
  'PENDING',
  'MET',
  'UNMET',
  'UNOBSERVED',
];

export type AcceptanceCriterionIdIssue = 'idRequired' | 'idFormat' | 'idDuplicate';
export type AcceptanceCriterionTextIssue = 'textRequired' | 'textTooLong' | 'textMultiline';

/** Counts Unicode code points, matching a server-side character count rather than UTF-16 units. */
export function countCriterionTextChars(text: string): number {
  return Array.from(text).length;
}

export function findCriterionIdIssue(
  id: string,
  earlierIds: ReadonlySet<string>,
): AcceptanceCriterionIdIssue | null {
  if (id.length === 0) return 'idRequired';
  if (!ACCEPTANCE_CRITERION_ID_PATTERN.test(id)) return 'idFormat';
  return earlierIds.has(id) ? 'idDuplicate' : null;
}

export function findCriterionTextIssue(text: string): AcceptanceCriterionTextIssue | null {
  if (text.trim().length === 0) return 'textRequired';
  if (LINE_BREAK_PATTERN.test(text)) return 'textMultiline';
  return countCriterionTextChars(text) > ACCEPTANCE_CRITERION_TEXT_MAX_LENGTH ? 'textTooLong' : null;
}

function assertLaunchCriteriaValid(criteria: readonly DagRunAcceptanceCriterionInput[]): void {
  if (criteria.length > ACCEPTANCE_CRITERIA_MAX_COUNT) {
    throw new Error(
      i18n.t('dag.acceptance.tooMany', { max: ACCEPTANCE_CRITERIA_MAX_COUNT }),
    );
  }
  const seenIds = new Set<string>();
  for (const criterion of criteria) {
    if (
      findCriterionIdIssue(criterion.id, seenIds) !== null ||
      findCriterionTextIssue(criterion.text) !== null
    ) {
      throw new Error(i18n.t('dag.acceptance.invalidLaunch', { id: criterion.id }));
    }
    seenIds.add(criterion.id);
  }
}

export type AcceptanceLaunchFields = Partial<{
  readonly acceptanceCriteria: readonly DagRunAcceptanceCriterionInput[];
  readonly captureBaseline: boolean;
}>;

/**
 * Builds the optional launch-request fields fail-closed. With no criteria the result is empty so the
 * wire request stays identical to a launch without acceptance criteria; `captureBaseline` is only sent
 * as `true` and only alongside at least one criterion.
 */
export function buildAcceptanceLaunchFields(
  acceptance: DagRunLaunchAcceptance | undefined,
): AcceptanceLaunchFields {
  if (acceptance === undefined || acceptance.criteria.length === 0) {
    return {};
  }
  assertLaunchCriteriaValid(acceptance.criteria);
  return {
    acceptanceCriteria: acceptance.criteria.map(({ id, text }) => ({ id, text })),
    ...(acceptance.captureBaseline ? { captureBaseline: true } : {}),
  };
}

/**
 * Re-launch carry-forward: a re-run of an existing DagRun keeps that run's criteria so it cannot be
 * delivered without the checks the user asked for. Baseline capture is deliberately not carried: the
 * workspace already holds the prior attempt's changes, so a fresh baseline would record failures the
 * earlier attempt introduced as pre-existing.
 */
export function carryForwardLaunchAcceptance(
  criteria: readonly DagRunAcceptanceCriterion[] | undefined,
): DagRunLaunchAcceptance | undefined {
  if (criteria === undefined || criteria.length === 0) {
    return undefined;
  }
  return {
    criteria: criteria.map(({ id, text }) => ({ id, text })),
    captureBaseline: false,
  };
}

function decodeDagRunAcceptanceCriterion(value: unknown, path: string): DagRunAcceptanceCriterion {
  const rec = expectRecord(value, path);
  return {
    id: expectString(requireField(rec, 'id', path), `${path}.id`),
    text: expectString(requireField(rec, 'text', path), `${path}.text`),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      ACCEPTANCE_CRITERION_STATUSES,
    ),
    evidence: expectNullable(requireField(rec, 'evidence', path), `${path}.evidence`, expectString),
  };
}

/** Decodes the REQUIRED inspection field `acceptanceCriteria` (`[]` when the run has none). */
export function decodeDagRunAcceptanceCriteria(
  rec: Record<string, unknown>,
  path: string,
): readonly DagRunAcceptanceCriterion[] {
  return decodeArray(
    requireField(rec, 'acceptanceCriteria', path),
    `${path}.acceptanceCriteria`,
    decodeDagRunAcceptanceCriterion,
  );
}
