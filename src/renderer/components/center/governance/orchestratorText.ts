import type { TFunction } from 'i18next';
import type {
  OrchestratorAdvanceResult,
  OrchestratorDecisionSummary,
  OrchestratorMotionSummary,
  OrchestratorSelection,
  OrchestratorSelectionSummary,
  OrchestratorSignal,
} from '../../../api/orchestratorGovernanceTypes';
import type { SuccessorPolicy } from '../../../api/organizationSuccessionTypes';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import type { MemberRoleView } from './orchestratorRules';
import { DISQUALIFIED_KEYS } from './successionText';

/** A ground against the Orchestrator in one line: what it is and when it was found. */
export function orchestratorSignalLine(t: TFunction, signal: OrchestratorSignal): string {
  const time = formatDateTime(signal.detectedAtMs);
  return signal.kind === 'POOR_DIRECT_RESULT'
    ? t('orchestratorGovernance.signals.line.POOR_DIRECT_RESULT', { time })
    : t('orchestratorGovernance.signals.line.VERIFIER_STANDING_LOST', { time });
}

/** A ground's facts in words: the team and its stars, or each leader it chose as verifier who was removed. */
export function orchestratorSignalFacts(t: TFunction, signal: OrchestratorSignal, nameOf: ParticipantNamer): readonly string[] {
  if (signal.kind === 'POOR_DIRECT_RESULT') {
    const { facts } = signal;
    return [
      t('orchestratorGovernance.facts.poorResult', {
        team: facts.teamName ?? t('orchestratorGovernance.facts.teamUnnamed'),
        accepted: facts.acceptedStars,
        total: facts.totalStars,
        obligations: facts.obligations,
      }),
      t('orchestratorGovernance.facts.decided', { time: formatDateTime(facts.decidedAtMs) }),
    ];
  }
  const { facts } = signal;
  return [
    t('orchestratorGovernance.facts.mistakes', { count: facts.mistakes.length, time: formatDateTime(facts.baselineMs) }),
    ...facts.mistakes.map((mistake) => {
      const name = mistake.leader.displayName ?? nameOf(mistake.leader.participationId, mistake.leader.profileId);
      const time = formatDateTime(mistake.factAtMs);
      return mistake.fact === 'RECALLED'
        ? t('orchestratorGovernance.facts.mistake.RECALLED', { name, time })
        : t('orchestratorGovernance.facts.mistake.REPLACED', { name, time });
    }),
  ];
}

const ROLE_KEYS = {
  stood: 'orchestratorGovernance.role.stood',
  declined: 'orchestratorGovernance.role.declined',
  invalid: 'orchestratorGovernance.role.invalid',
  notRun: 'orchestratorGovernance.role.notRun',
  pending: 'orchestratorGovernance.role.pending',
  notQualified: 'orchestratorGovernance.role.notQualified',
  notAsked: 'orchestratorGovernance.role.notAsked',
} as const;

const NOT_ELIGIBLE_KEYS = {
  OPEN_RECALL: 'orchestratorGovernance.role.notEligible.OPEN_RECALL',
  OPEN_RECALL_REVIEW: 'orchestratorGovernance.role.notEligible.OPEN_RECALL_REVIEW',
  UNRESPONSIVE: 'orchestratorGovernance.role.notEligible.UNRESPONSIVE',
} as const;

const VERIFYING_KEYS = {
  NOT_QUALIFIED: 'orchestratorGovernance.role.verifying.NOT_QUALIFIED',
  DECLINED: 'orchestratorGovernance.role.verifying.DECLINED',
  EARLIER_ROUND: 'orchestratorGovernance.role.verifying.EARLIER_ROUND',
} as const;

const FIXED_KEYS = {
  DECLINED_EARLIER: 'orchestratorGovernance.role.fixed.DECLINED_EARLIER',
  VERIFIED_EARLIER: 'orchestratorGovernance.role.fixed.VERIFIED_EARLIER',
} as const;

const POOL_KEYS = {
  mayVerify: 'orchestratorGovernance.role.pool.mayVerify',
  noStanding: 'orchestratorGovernance.role.pool.noStanding',
} as const;

type RoleKey =
  | (typeof ROLE_KEYS)[keyof typeof ROLE_KEYS]
  | (typeof NOT_ELIGIBLE_KEYS)[keyof typeof NOT_ELIGIBLE_KEYS]
  | (typeof VERIFYING_KEYS)[keyof typeof VERIFYING_KEYS]
  | (typeof FIXED_KEYS)[keyof typeof FIXED_KEYS]
  | (typeof POOL_KEYS)[keyof typeof POOL_KEYS];

/** The i18n keys that say a member's role, then (if it is in the verifier pool) whether it may verify. */
export function memberRoleKeys(view: MemberRoleView): readonly RoleKey[] {
  const { role } = view;
  let key: RoleKey;
  switch (role.kind) {
    case 'notEligible':
      key = NOT_ELIGIBLE_KEYS[role.reason];
      break;
    case 'verifying':
      key = VERIFYING_KEYS[role.because];
      break;
    case 'fixed':
      key = FIXED_KEYS[role.role];
      break;
    default:
      key = ROLE_KEYS[role.kind];
  }
  return view.pool === null ? [key] : [key, POOL_KEYS[view.pool]];
}

/** Why a member does not qualify to stand, with the server's thresholds (or a threshold-free note on 1-read Inbox expansion). */
export function disqualifiedText(t: TFunction, reason: keyof typeof DISQUALIFIED_KEYS | null, policy: SuccessorPolicy | null): string | null {
  if (reason === null) return null;
  if (policy !== null) return t(DISQUALIFIED_KEYS[reason], { ...policy });
  if (reason === 'EXCLUDED_INCUMBENT') return t('organizationGovernance.members.disqualified.EXCLUDED_INCUMBENT');
  if (reason === 'NOT_EVALUABLE') return t('organizationGovernance.members.disqualified.NOT_EVALUABLE');
  return t('orchestratorGovernance.role.notQualified');
}

/** A member's result once the round is decided: selected, tied, accepted with its rank, or why not. */
export function memberResultText(t: TFunction, member: OrchestratorSelection['members'][number]): string | null {
  if (member.selected) return t('orchestratorGovernance.role.result.selected');
  if (member.tied) return t('orchestratorGovernance.role.result.tied');
  switch (member.result) {
    case null:
      return null;
    case 'ACCEPTED':
      return t('orchestratorGovernance.role.result.accepted', { rank: member.rank ?? '–' });
    case 'NOT_ACCEPTED':
      return t('orchestratorGovernance.role.result.NOT_ACCEPTED');
    case 'DROPPED':
      return t('orchestratorGovernance.role.result.DROPPED');
  }
}

type SelectionEnd = Pick<OrchestratorSelection, 'outcome' | 'notSelectedReason' | 'voidReason'>;

const NOT_SELECTED_KEYS = {
  NO_STANDING_CANDIDATE: 'orchestratorGovernance.selection.outcome.NO_STANDING_CANDIDATE',
  NO_ACCEPTED_CANDIDATE: 'orchestratorGovernance.selection.outcome.NO_ACCEPTED_CANDIDATE',
  EXACT_TIE: 'orchestratorGovernance.selection.outcome.EXACT_TIE',
  CANDIDATES_DROPPED: 'orchestratorGovernance.selection.outcome.CANDIDATES_DROPPED',
  REFERRED_TO_OWNER: 'orchestratorGovernance.selection.outcome.REFERRED_TO_OWNER',
} as const satisfies Record<NonNullable<OrchestratorSelection['notSelectedReason']>, string>;

/** A decided round in a sentence; null while it runs. */
export function selectionOutcomeText(t: TFunction, selection: SelectionEnd, selectedName: string): string | null {
  const { outcome } = selection;
  if (outcome === null) return null;
  if (outcome === 'SELECTED') return t('orchestratorGovernance.selection.outcome.SELECTED', { name: selectedName });
  if (outcome === 'VOIDED') {
    return selection.voidReason === 'ORGANIZATION_ARCHIVED'
      ? t('orchestratorGovernance.selection.outcome.ORGANIZATION_ARCHIVED')
      : t('orchestratorGovernance.selection.outcome.NOT_RUN');
  }
  // A round decided without a recorded reason says only that nobody was selected.
  return selection.notSelectedReason === null
    ? t('orchestratorGovernance.selection.outcome.NOT_SELECTED')
    : t(NOT_SELECTED_KEYS[selection.notSelectedReason]);
}

/** A past vote's outcome in a few words. */
export function motionSummaryOutcome(t: TFunction, summary: OrchestratorMotionSummary): string {
  switch (summary.outcome) {
    case null:
      return t('orchestratorGovernance.history.votes.outcome.open');
    case 'REPLACE':
      return t('orchestratorGovernance.history.votes.outcome.REPLACE');
    case 'RETAINED':
      return t('orchestratorGovernance.history.votes.outcome.RETAINED');
    case 'VOIDED':
      return summary.voidReason === 'ORGANIZATION_ARCHIVED'
        ? t('orchestratorGovernance.history.votes.outcome.ORGANIZATION_ARCHIVED')
        : t('orchestratorGovernance.history.votes.outcome.NOT_RUN');
  }
}

/** A past round's outcome in a few words. */
export function selectionSummaryOutcome(t: TFunction, summary: OrchestratorSelectionSummary): string {
  switch (summary.outcome) {
    case null:
      return t('orchestratorGovernance.history.selections.outcome.open');
    case 'SELECTED':
      return t('orchestratorGovernance.history.selections.outcome.SELECTED');
    case 'NOT_SELECTED':
      return t('orchestratorGovernance.history.selections.outcome.NOT_SELECTED');
    case 'VOIDED':
      return summary.voidReason === 'ORGANIZATION_ARCHIVED'
        ? t('orchestratorGovernance.history.selections.outcome.ORGANIZATION_ARCHIVED')
        : t('orchestratorGovernance.history.selections.outcome.NOT_RUN');
  }
}

const RESOLUTION_KEYS = {
  KEEP: 'orchestratorGovernance.decision.resolution.KEEP',
  REPLACE: 'orchestratorGovernance.decision.resolution.REPLACE',
  APPOINT: 'orchestratorGovernance.decision.resolution.APPOINT',
  KEEP_CURRENT: 'orchestratorGovernance.decision.resolution.KEEP_CURRENT',
  RETRY: 'orchestratorGovernance.decision.resolution.RETRY',
} as const;

const ORCHESTRATOR_REVERSIBILITY_KEYS = {
  ORCHESTRATOR_REVIEW: {
    KEEP: 'orchestratorGovernance.decision.reversibility.ORCHESTRATOR_REVIEW.KEEP',
    REPLACE: 'orchestratorGovernance.decision.reversibility.ORCHESTRATOR_REVIEW.REPLACE',
  },
  ORCHESTRATOR_APPOINTMENT: {
    APPOINT: 'orchestratorGovernance.decision.reversibility.ORCHESTRATOR_APPOINTMENT.APPOINT',
    KEEP_CURRENT: 'orchestratorGovernance.decision.reversibility.ORCHESTRATOR_APPOINTMENT.KEEP_CURRENT',
  },
  ORCHESTRATOR_SELECTION_STALLED: {
    RETRY: 'orchestratorGovernance.decision.reversibility.ORCHESTRATOR_SELECTION_STALLED.RETRY',
    KEEP_CURRENT: 'orchestratorGovernance.decision.reversibility.ORCHESTRATOR_SELECTION_STALLED.KEEP_CURRENT',
  },
} as const;

type OrchestratorReversibilityKey = {
  [K in keyof typeof ORCHESTRATOR_REVERSIBILITY_KEYS]: (typeof ORCHESTRATOR_REVERSIBILITY_KEYS)[K][keyof (typeof ORCHESTRATOR_REVERSIBILITY_KEYS)[K]];
}[keyof typeof ORCHESTRATOR_REVERSIBILITY_KEYS];

/** Reversibility line shown beside an Orchestrator decision option, or null if none is mapped. */
export function orchestratorReversibilityText(
  t: TFunction,
  kind: 'ORCHESTRATOR_REVIEW' | 'ORCHESTRATOR_APPOINTMENT' | 'ORCHESTRATOR_SELECTION_STALLED',
  resolution: keyof typeof RESOLUTION_KEYS,
): string | null {
  const table: Partial<Readonly<Record<keyof typeof RESOLUTION_KEYS, OrchestratorReversibilityKey>>> =
    ORCHESTRATOR_REVERSIBILITY_KEYS[kind];
  const key = table[resolution];
  return key === undefined ? null : t(key);
}

export function resolutionLabel(t: TFunction, resolution: keyof typeof RESOLUTION_KEYS): string {
  return t(RESOLUTION_KEYS[resolution]);
}

/**
 * A past decision's result: waiting, no longer needed, or the answer given; a keep says whether it counts as
 * keeping the Orchestrator (a keep for too few leaders does not).
 */
export function decisionSummaryOutcome(t: TFunction, summary: OrchestratorDecisionSummary): readonly string[] {
  if (summary.state === 'OPEN') return [t('orchestratorGovernance.history.decisions.state.OPEN')];
  if (summary.state === 'SUPERSEDED' || summary.resolution === null) return [t('orchestratorGovernance.history.decisions.state.SUPERSEDED')];
  const answer = resolutionLabel(t, summary.resolution);
  if (summary.countsAsRetention === null) return [answer];
  return [
    answer,
    summary.countsAsRetention
      ? t('orchestratorGovernance.history.decisions.retention.counts')
      : t('orchestratorGovernance.history.decisions.retention.notCounted'),
  ];
}

const OPENED_KEYS = {
  MOTION: 'orchestratorGovernance.advance.opened.MOTION',
  SELECTION: 'orchestratorGovernance.advance.opened.SELECTION',
  OWNER_DECISION: 'orchestratorGovernance.advance.opened.OWNER_DECISION',
} as const;

const MOTION_DECIDED_KEYS = {
  REPLACE: 'orchestratorGovernance.advance.decided.MOTION.REPLACE',
  RETAINED: 'orchestratorGovernance.advance.decided.MOTION.RETAINED',
  VOIDED: 'orchestratorGovernance.advance.decided.MOTION.VOIDED',
} as const;

const SELECTION_DECIDED_KEYS = {
  SELECTED: 'orchestratorGovernance.advance.decided.SELECTION.SELECTED',
  NOT_SELECTED: 'orchestratorGovernance.advance.decided.SELECTION.NOT_SELECTED',
  VOIDED: 'orchestratorGovernance.advance.decided.SELECTION.VOIDED',
} as const;

/** One line saying what an organization advance did; it never claims more than the server reported. */
export function orchestratorAdvanceSummary(t: TFunction, result: OrchestratorAdvanceResult, nameOf: ParticipantNamer): string {
  const parts: string[] = [];
  if (result.opened !== null) parts.push(t(OPENED_KEYS[result.opened.kind]));
  if (result.launchedTurnIds.length > 0) parts.push(t('organizationGovernance.advance.launched', { count: result.launchedTurnIds.length }));
  if (result.skippedTurnIds.length > 0) parts.push(t('organizationGovernance.advance.skipped', { count: result.skippedTurnIds.length }));
  const { decided, seated } = result;
  if (decided !== null) {
    parts.push(decided.kind === 'MOTION' ? t(MOTION_DECIDED_KEYS[decided.outcome]) : t(SELECTION_DECIDED_KEYS[decided.outcome]));
  }
  if (seated !== null) parts.push(t('orchestratorGovernance.advance.seated', { name: nameOf(seated.actor.participationId, seated.actor.profileId) }));
  return parts.length === 0 ? t('organizationGovernance.advance.nothing') : parts.join(' · ');
}
