import type { TFunction } from 'i18next';
import type {
  GovernanceTurnState,
  OwnerDecisionKind,
  OwnerResolution,
  SelectionPhase,
  StatementInvalidReason,
  SuccessorCriterion,
  SuccessorDisqualifiedReason,
  SuccessorJudgment,
  SuccessorAdvanceResult,
  SuccessorStanding,
} from '../../../api/organizationSuccessionTypes';
import { OWNER_RESOLUTIONS } from '../../../api/organizationGovernanceWire';
import type { MemberVerdict, SelectedBy, SelectionResult } from './successionRules';

export const STANDING_KEYS = {
  NO_QUALIFIED_MEMBER: 'organizationGovernance.succession.standing.NO_QUALIFIED_MEMBER',
  SELECTION_DUE: 'organizationGovernance.succession.standing.SELECTION_DUE',
  SELECTION_OPEN: 'organizationGovernance.succession.standing.SELECTION_OPEN',
  WAITING_REOPEN: 'organizationGovernance.succession.standing.WAITING_REOPEN',
  OWNER_DECISION_DUE: 'organizationGovernance.succession.standing.OWNER_DECISION_DUE',
  OWNER_DECISION_OPEN: 'organizationGovernance.succession.standing.OWNER_DECISION_OPEN',
} as const satisfies Record<Exclude<SuccessorStanding, 'NOT_APPLICABLE'>, string>;

export const PHASE_KEYS = {
  STATEMENTS: 'organizationGovernance.succession.phase.STATEMENTS',
  VERIFICATION: 'organizationGovernance.succession.phase.VERIFICATION',
} as const satisfies Record<SelectionPhase, string>;

export const SELECTED_BY_KEYS = {
  only: 'organizationGovernance.selection.outcome.selectedOnly',
  rate: 'organizationGovernance.selection.outcome.selectedByRate',
  density: 'organizationGovernance.selection.outcome.selectedByDensity',
} as const satisfies Record<SelectedBy, string>;

export const SELECTION_OUTCOME_KEYS = {
  NO_ACCEPTED_CANDIDATE: 'organizationGovernance.selection.outcome.NO_ACCEPTED_CANDIDATE',
  EXACT_TIE: 'organizationGovernance.selection.outcome.EXACT_TIE',
  LEADERSHIP_CHANGED: 'organizationGovernance.selection.outcome.LEADERSHIP_CHANGED',
  TEAM_RETIRED: 'organizationGovernance.selection.outcome.TEAM_RETIRED',
} as const satisfies Record<Exclude<SelectionResult, 'SELECTED'>, string>;

export const SELECTION_HISTORY_KEYS = {
  SELECTED: 'organizationGovernance.selectionHistory.outcome.SELECTED',
  NO_ACCEPTED_CANDIDATE: 'organizationGovernance.selectionHistory.outcome.NO_ACCEPTED_CANDIDATE',
  EXACT_TIE: 'organizationGovernance.selectionHistory.outcome.EXACT_TIE',
  LEADERSHIP_CHANGED: 'organizationGovernance.selectionHistory.outcome.LEADERSHIP_CHANGED',
  TEAM_RETIRED: 'organizationGovernance.selectionHistory.outcome.TEAM_RETIRED',
} as const satisfies Record<SelectionResult, string>;

const DISQUALIFIED_KEYS = {
  EXCLUDED_INCUMBENT: 'organizationGovernance.members.disqualified.EXCLUDED_INCUMBENT',
  NOT_EVALUABLE: 'organizationGovernance.members.disqualified.NOT_EVALUABLE',
  BELOW_MINIMUM_WORK: 'organizationGovernance.members.disqualified.BELOW_MINIMUM_WORK',
  NO_HIGH_DIFFICULTY_WORK: 'organizationGovernance.members.disqualified.NO_HIGH_DIFFICULTY_WORK',
  BELOW_MINIMUM_RATE: 'organizationGovernance.members.disqualified.BELOW_MINIMUM_RATE',
} as const satisfies Record<SuccessorDisqualifiedReason, string>;

const VERDICT_KEYS = {
  qualified: 'organizationGovernance.members.verdict.qualified',
  selected: 'organizationGovernance.members.verdict.selected',
  tied: 'organizationGovernance.members.verdict.tied',
  outranked: 'organizationGovernance.members.verdict.outranked',
  NOT_JOINED: 'organizationGovernance.members.verdict.NOT_JOINED',
  NOT_QUALIFIED: 'organizationGovernance.members.verdict.NOT_QUALIFIED',
  DECLINED: 'organizationGovernance.members.verdict.DECLINED',
  INVALID: 'organizationGovernance.members.verdict.INVALID',
  NO_STATEMENT: 'organizationGovernance.members.verdict.NO_STATEMENT',
  NOT_ACCEPTED: 'organizationGovernance.members.verdict.NOT_ACCEPTED',
} as const;

type VerdictKey = (typeof DISQUALIFIED_KEYS)[SuccessorDisqualifiedReason] | (typeof VERDICT_KEYS)[keyof typeof VERDICT_KEYS];

/** The i18n key that says in plain words where a member stands. */
export function memberVerdictKey(verdict: MemberVerdict): VerdictKey {
  switch (verdict.kind) {
    case 'disqualified':
      return DISQUALIFIED_KEYS[verdict.reason];
    case 'standing':
      return VERDICT_KEYS[verdict.standing];
    default:
      return VERDICT_KEYS[verdict.kind];
  }
}

export const INVALID_REASON_KEYS = {
  MISSING_SECTION: 'organizationGovernance.statements.invalidReason.MISSING_SECTION',
  SECTION_OUT_OF_BOUNDS: 'organizationGovernance.statements.invalidReason.SECTION_OUT_OF_BOUNDS',
  BAD_CITATION: 'organizationGovernance.statements.invalidReason.BAD_CITATION',
  DECLINE_REASON_MISSING: 'organizationGovernance.statements.invalidReason.DECLINE_REASON_MISSING',
  MALFORMED_REPLY: 'organizationGovernance.statements.invalidReason.MALFORMED_REPLY',
} as const satisfies Record<StatementInvalidReason, string>;

export const CRITERION_KEYS = {
  GOAL: 'organizationGovernance.statements.criterion.GOAL',
  PLAN: 'organizationGovernance.statements.criterion.PLAN',
  RISKS: 'organizationGovernance.statements.criterion.RISKS',
  HANDOVER: 'organizationGovernance.statements.criterion.HANDOVER',
} as const satisfies Record<SuccessorCriterion, string>;

export const JUDGMENT_KEYS = {
  MET: 'organizationGovernance.statements.judgment.MET',
  UNMET: 'organizationGovernance.statements.judgment.UNMET',
  UNOBSERVED: 'organizationGovernance.statements.judgment.UNOBSERVED',
} as const satisfies Record<SuccessorJudgment, string>;

export const TURN_STATE_KEYS = {
  PENDING: 'organizationGovernance.turns.status.PENDING',
  DISPATCHED: 'organizationGovernance.turns.status.DISPATCHED',
  COMPLETED: 'organizationGovernance.turns.status.COMPLETED',
  MALFORMED: 'organizationGovernance.turns.status.MALFORMED',
  FAILED: 'organizationGovernance.turns.status.FAILED',
  SKIPPED: 'organizationGovernance.turns.status.SKIPPED',
  LOST: 'organizationGovernance.turns.status.LOST',
  CANCELLED: 'organizationGovernance.turns.status.CANCELLED',
} as const satisfies Record<GovernanceTurnState, string>;

/**
 * Why a turn's reply was unusable (MALFORMED), why its agent could not be asked (SKIPPED), or why its run
 * failed or never started, for every code Orchestration and the runner emit. The set stays open: another
 * runner `CLI_*` code, or any other code, gets a general sentence.
 */
const RUN_CODE_KEYS = {
  REPLY_TOO_LONG: 'organizationGovernance.turns.code.REPLY_TOO_LONG',
  NOT_ONE_JSON_BLOCK: 'organizationGovernance.turns.code.NOT_ONE_JSON_BLOCK',
  INVALID_JSON: 'organizationGovernance.turns.code.INVALID_JSON',
  INVALID_SHAPE: 'organizationGovernance.turns.code.INVALID_SHAPE',
  TOKEN_MISMATCH: 'organizationGovernance.turns.code.TOKEN_MISMATCH',
  NO_CRITERION_LINE: 'organizationGovernance.turns.code.NO_CRITERION_LINE',
  PROFILE_NOT_FOUND: 'organizationGovernance.turns.code.PROFILE_NOT_FOUND',
  PROFILE_DISABLED: 'organizationGovernance.turns.code.PROFILE_DISABLED',
  PROFILE_RETIRED: 'organizationGovernance.turns.code.PROFILE_RETIRED',
  NO_EXECUTION_PREFERENCE: 'organizationGovernance.turns.code.NO_EXECUTION_PREFERENCE',
  PROVIDER_DISABLED: 'organizationGovernance.turns.code.PROVIDER_DISABLED',
  MODEL_RETIRED: 'organizationGovernance.turns.code.MODEL_RETIRED',
  MODEL_EXCLUDED: 'organizationGovernance.turns.code.MODEL_EXCLUDED',
  MODEL_ENGINE_MISMATCH: 'organizationGovernance.turns.code.MODEL_ENGINE_MISMATCH',
  RUNNER_BUSY: 'organizationGovernance.turns.code.RUNNER_BUSY',
  RUNNER_UNREACHABLE: 'organizationGovernance.turns.code.RUNNER_UNREACHABLE',
  RUNNER_UNAVAILABLE: 'organizationGovernance.turns.code.RUNNER_UNAVAILABLE',
  RUNNER_DISCONNECTED: 'organizationGovernance.turns.code.RUNNER_DISCONNECTED',
  RUNNER_TIMEOUT: 'organizationGovernance.turns.code.RUNNER_TIMEOUT',
  RUNNER_FAILED: 'organizationGovernance.turns.code.RUNNER_FAILED',
  RUNNER_REJECTED: 'organizationGovernance.turns.code.RUNNER_REJECTED',
  CLI_BUSY: 'organizationGovernance.turns.code.CLI_BUSY',
  CLI_OUTPUT_MISSING: 'organizationGovernance.turns.code.CLI_OUTPUT_MISSING',
  CLI_OUTPUT_LIMIT: 'organizationGovernance.turns.code.CLI_OUTPUT_LIMIT',
  CLI_TIMEOUT: 'organizationGovernance.turns.code.CLI_TIMEOUT',
  CLI_ROUTE_UNAVAILABLE: 'organizationGovernance.turns.code.CLI_ROUTE_UNAVAILABLE',
  CLI_NOT_FOUND: 'organizationGovernance.turns.code.CLI_NOT_FOUND',
  CLI_INVALID_WORKSPACE: 'organizationGovernance.turns.code.CLI_INVALID_WORKSPACE',
  CLI_FAILED: 'organizationGovernance.turns.code.CLI_FAILED',
  CLI_CANCELLED: 'organizationGovernance.turns.code.CLI_CANCELLED',
  CLI_AUTH_REQUIRED: 'organizationGovernance.turns.code.CLI_AUTH_REQUIRED',
} as const;

function isKnownRunCode(code: string): code is keyof typeof RUN_CODE_KEYS {
  return Object.hasOwn(RUN_CODE_KEYS, code);
}

/** A turn's failure or release code in plain words; never only the bare code. */
export function runCodeText(t: TFunction, code: string): string {
  if (isKnownRunCode(code)) return t(RUN_CODE_KEYS[code]);
  return t(code.startsWith('CLI_') ? 'organizationGovernance.turns.code.otherCli' : 'organizationGovernance.turns.code.other');
}

export const DECISION_KIND_KEYS = {
  SUCCESSOR_SELECTION_STALLED: 'organizationGovernance.decision.kind.SUCCESSOR_SELECTION_STALLED',
  VERIFIER_UNAVAILABLE: 'organizationGovernance.decision.kind.VERIFIER_UNAVAILABLE',
} as const satisfies Record<OwnerDecisionKind, string>;

export const RESOLUTION_KEYS = {
  RETRY: 'organizationGovernance.decision.resolution.RETRY',
  KEEP_ORCHESTRATOR: 'organizationGovernance.decision.resolution.KEEP_ORCHESTRATOR',
  REINSTATE_VERIFIER: 'organizationGovernance.decision.resolution.REINSTATE_VERIFIER',
} as const satisfies Record<OwnerResolution, string>;

type ConsequenceKeys = {
  readonly [K in OwnerDecisionKind]: Record<(typeof OWNER_RESOLUTIONS)[K][number], string>;
};

/** What each allowed answer does, per decision kind (the same answer can mean different things). */
export const CONSEQUENCE_KEYS = {
  SUCCESSOR_SELECTION_STALLED: {
    RETRY: 'organizationGovernance.decision.consequence.SUCCESSOR_SELECTION_STALLED.RETRY',
    KEEP_ORCHESTRATOR: 'organizationGovernance.decision.consequence.SUCCESSOR_SELECTION_STALLED.KEEP_ORCHESTRATOR',
  },
  VERIFIER_UNAVAILABLE: {
    REINSTATE_VERIFIER: 'organizationGovernance.decision.consequence.VERIFIER_UNAVAILABLE.REINSTATE_VERIFIER',
    KEEP_ORCHESTRATOR: 'organizationGovernance.decision.consequence.VERIFIER_UNAVAILABLE.KEEP_ORCHESTRATOR',
  },
} as const satisfies ConsequenceKeys;

type ConsequenceKey = {
  [K in OwnerDecisionKind]: (typeof CONSEQUENCE_KEYS)[K][keyof (typeof CONSEQUENCE_KEYS)[K]];
}[OwnerDecisionKind];

export interface ResolutionOption {
  readonly resolution: OwnerResolution;
  readonly consequenceKey: ConsequenceKey;
}

/** The answers offered for a decision of this kind, each with what it does. */
export function resolutionOptions(kind: OwnerDecisionKind): readonly ResolutionOption[] {
  switch (kind) {
    case 'SUCCESSOR_SELECTION_STALLED': {
      const keys = CONSEQUENCE_KEYS[kind];
      return OWNER_RESOLUTIONS[kind].map((resolution) => ({ resolution, consequenceKey: keys[resolution] }));
    }
    case 'VERIFIER_UNAVAILABLE': {
      const keys = CONSEQUENCE_KEYS[kind];
      return OWNER_RESOLUTIONS[kind].map((resolution) => ({ resolution, consequenceKey: keys[resolution] }));
    }
  }
}

/** One line saying what an advance did; it never claims more than the server reported. */
export function advanceSummary(t: TFunction, result: SuccessorAdvanceResult): string {
  const parts: string[] = [];
  if (result.openedSelectionId !== null) parts.push(t('organizationGovernance.succession.advance.opened'));
  if (result.launchedTurnIds.length > 0) parts.push(t('organizationGovernance.succession.advance.launched', { count: result.launchedTurnIds.length }));
  if (result.skippedTurnIds.length > 0) parts.push(t('organizationGovernance.succession.advance.skipped', { count: result.skippedTurnIds.length }));
  if (result.decidedOutcome !== null) parts.push(t('organizationGovernance.succession.advance.decided'));
  return parts.length === 0 ? t('organizationGovernance.succession.advance.nothing') : parts.join(' · ');
}
