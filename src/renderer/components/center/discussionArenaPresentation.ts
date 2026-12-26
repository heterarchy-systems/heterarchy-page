import type { TFunction } from 'i18next';
import type { DiscussionPhaseKind } from '../../api/types';
import {
  buildDiscussionParticipantCards,
  extractMonogram,
  formatParticipantDisplayNameById,
  resolveTurnRoleTag,
  type DiscussionParticipantCardItem,
  type TurnRoleTagId,
} from './discussionArenaParticipantCards';
import {
  buildTurnEditorialMeta,
  findLatestResolutionDraft,
  formatClockHHMM,
  formatIssueSubtitle,
  formatTurnLatencyLabel,
  groupTurnsByRound,
  resolveFocusedIssueBanner,
  resolveModelDisplayName,
  resolveTurnRoundIndex,
  resolveTurnSpeakerName,
  type DiscussionFocusedIssueBannerData,
  type DiscussionRoundGroup,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaTurnGroups';
import type {
  DiscussionActiveStep,
  DiscussionStepSpec,
  DiscussionTurn,
} from './discussionClientContracts';

export { deriveConciseDiscussionTitle } from './discussionTitleHelpers';
export { cleanTurnBodyText } from './discussionTurnExcerpt';
export {
  buildDiscussionParticipantCards,
  buildTurnEditorialMeta,
  extractMonogram,
  findLatestResolutionDraft,
  formatClockHHMM,
  formatIssueSubtitle,
  formatParticipantDisplayNameById,
  formatTurnLatencyLabel,
  groupTurnsByRound,
  resolveFocusedIssueBanner,
  resolveModelDisplayName,
  resolveTurnRoleTag,
  resolveTurnRoundIndex,
  resolveTurnSpeakerName,
  type DiscussionFocusedIssueBannerData,
  type DiscussionParticipantCardItem,
  type DiscussionRoundGroup,
  type DiscussionTurnEditorialMeta,
};

export interface DiscussionPhaseStepperItem {
  readonly id: string;
  readonly label: string;
  readonly status: 'completed' | 'active' | 'upcoming';
}

type TriadStageId = 'opening' | 'rebuttal' | 'synthesis';

const CANONICAL_PHASES: readonly TurnRoleTagId[] = ['opening', 'issues', 'cross', 'revise', 'synthesis'];
const CANONICAL_TRIAD_STAGES: readonly TriadStageId[] = ['opening', 'rebuttal', 'synthesis'];

function resolveCanonicalPhaseIndex(
  currentPhase: DiscussionPhaseKind | null | undefined,
  running: boolean,
  hasConclusion: boolean,
  steps: readonly DiscussionStepSpec[],
  activeStep: DiscussionActiveStep | null,
  turns: readonly DiscussionTurn[],
): number {
  if (hasConclusion && !running) {
    return 4;
  }
  switch (currentPhase) {
    case 'phase_0_setup':
    case 'phase_1_opening':
      return 0;
    case 'phase_2_issue_structuring':
      return 1;
    case 'phase_3_cross_review':
      return 2;
    case 'phase_3_5_resolution_draft':
    case 'phase_4_final_stance':
      return 3;
    case 'phase_5_synthesis':
      return 4;
    default:
      break;
  }
  if (activeStep !== null) {
    if (activeStep.round <= 1) {
      return activeStep.role === 'moderator' ? 1 : 0;
    }
    if (steps.length > 0 && activeStep.stepIndex >= steps.length - 1) {
      return 4;
    }
    return activeStep.role === 'moderator' ? 3 : 2;
  }
  if (turns.length === 0) {
    return 0;
  }
  const hasModeratorTurn = turns.some((turn) => turn.role === 'moderator');
  return hasModeratorTurn ? 2 : 0;
}

function resolveTriadStageIndex(
  running: boolean,
  hasConclusion: boolean,
  steps: readonly DiscussionStepSpec[],
  activeStep: DiscussionActiveStep | null,
  turns: readonly DiscussionTurn[],
): number {
  if (hasConclusion && !running) {
    return 2;
  }
  if (activeStep !== null) {
    const matchedStep = steps.find((step) => step.stepIndex === activeStep.stepIndex);
    const isFinalModeratorStep =
      matchedStep?.convergenceGate === true ||
      (steps.length > 0 && activeStep.stepIndex >= steps.length - 1 && activeStep.role === 'moderator');
    if (isFinalModeratorStep) {
      return 2;
    }
    if (matchedStep?.opening === true || (activeStep.round <= 1 && activeStep.role !== 'moderator')) {
      return 0;
    }
    return 1;
  }
  if (turns.length === 0) {
    return 0;
  }
  const hasModeratorTurn = turns.some((turn) => turn.role === 'moderator');
  return hasModeratorTurn ? 1 : 0;
}

export function buildDiscussionPhaseStepper(input: {
  readonly currentPhase?: DiscussionPhaseKind | null | undefined;
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly turns: readonly DiscussionTurn[];
  readonly t: TFunction;
}): readonly DiscussionPhaseStepperItem[] {
  const allComplete = input.hasConclusion && !input.running;
  if (input.currentPhase === undefined || input.currentPhase === null) {
    const triadIdx = resolveTriadStageIndex(
      input.running,
      input.hasConclusion,
      input.steps,
      input.activeStep,
      input.turns,
    );
    return CANONICAL_TRIAD_STAGES.map((stage, idx) => ({
      id: `triad-${stage}`,
      label: input.t(`discussionArena.presentation.triadStage.${stage}`),
      status: allComplete || idx < triadIdx ? 'completed' : idx === triadIdx ? 'active' : 'upcoming',
    }));
  }
  const activeIdx = resolveCanonicalPhaseIndex(
    input.currentPhase,
    input.running,
    input.hasConclusion,
    input.steps,
    input.activeStep,
    input.turns,
  );
  return CANONICAL_PHASES.map((phase, idx) => ({
    id: phase,
    label: input.t(`discussionArena.presentation.tag.${phase}`),
    status: allComplete || idx < activeIdx ? 'completed' : idx === activeIdx ? 'active' : 'upcoming',
  }));
}
