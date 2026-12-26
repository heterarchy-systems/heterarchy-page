import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveDiscussionCompactionState } from '../workspace/discussionPaneHelpers';
import type { DiscussionStepLiveTrace } from './DiscussionArenaLiveTraceCard';
import { collectDiscussionArenaMockups } from './discussionArenaMockups';
import {
  buildDiscussionParticipantCards,
  buildDiscussionPhaseStepper,
  buildTurnEditorialMeta,
  groupTurnsByRound,
  resolveFocusedIssueBanner,
} from './discussionArenaPresentation';
import {
  buildDefaultPlanningProgress,
  deduplicateLiveActivities,
  findLatestLiveEventText,
  resolveArenaFallbackTrace,
  resolveArenaLifecycleFlags,
  resolveCurrentRoundNumber,
  resolveEffectiveActiveSteps,
  resolveEffectiveMaxRounds,
  resolveRawVisibleTurns,
} from './discussionArenaViewHelpers';
import {
  filterArenaTurnsBySelection,
  resolveLegacyRecoveryResumeHandler,
} from './discussionMultipartyConfig';
import { collectPendingQuestionCards } from './discussionPendingQuestions';
import { extractDiscussionSourcesByParticipant } from './discussionSources';
import type { DiscussionArenaViewProps } from './discussionArenaTypes';

function useArenaRoundDerivations(
  props: DiscussionArenaViewProps,
  participantFilter: string,
) {
  const { t } = useTranslation();
  const effectiveActiveSteps = useMemo(
    () => resolveEffectiveActiveSteps(props.activeSteps, props.activeStep),
    [props.activeSteps, props.activeStep],
  );
  const primaryActiveStep = effectiveActiveSteps[0] ?? props.activeStep;
  const allTurnMetas = useMemo(
    () =>
      props.turns.map((turn, idx) => ({
        turn,
        meta: buildTurnEditorialMeta({
          turn,
          fallbackTurnSeq: idx + 1,
          steps: props.steps,
          multiparty: props.multiparty,
          appliedPersonas: props.appliedPersonas,
          t,
        }),
      })),
    [props.turns, props.steps, props.multiparty, props.appliedPersonas, t],
  );
  const arenaMockups = useMemo(
    () =>
      collectDiscussionArenaMockups({
        allTurnMetas,
        conclusion: props.conclusion,
        steps: props.steps,
        multiparty: props.multiparty,
        appliedPersonas: props.appliedPersonas,
        t,
      }),
    [allTurnMetas, props.conclusion, props.steps, props.multiparty, props.appliedPersonas, t],
  );
  const rawVisibleTurns = useMemo(
    () => resolveRawVisibleTurns(props.turns, props.conclusion),
    [props.turns, props.conclusion],
  );
  const visibleTurns = useMemo(
    () => filterArenaTurnsBySelection(rawVisibleTurns, participantFilter, 'all'),
    [rawVisibleTurns, participantFilter],
  );
  const roundGroups = useMemo(
    () =>
      groupTurnsByRound({
        turns: visibleTurns,
        steps: props.steps,
        activeStep: primaryActiveStep,
        running: props.running,
        multiparty: props.multiparty,
        appliedPersonas: props.appliedPersonas,
        t,
      }),
    [
      visibleTurns,
      props.steps,
      primaryActiveStep,
      props.running,
      props.multiparty,
      props.appliedPersonas,
      t,
    ],
  );
  const currentRoundNumber = useMemo(
    () => resolveCurrentRoundNumber(allTurnMetas, props.running, primaryActiveStep),
    [allTurnMetas, props.running, primaryActiveStep],
  );
  const effectiveMaxRounds = useMemo(
    () => resolveEffectiveMaxRounds(props.maxRounds, props.steps, currentRoundNumber),
    [props.maxRounds, props.steps, currentRoundNumber],
  );
  const currentRoundSidebarTurns = useMemo(() => {
    const matching = allTurnMetas
      .filter((entry) => entry.meta.roundIndex === currentRoundNumber)
      .map((entry) => entry.meta);
    return matching.length > 0 ? matching : allTurnMetas.map((entry) => entry.meta);
  }, [allTurnMetas, currentRoundNumber]);

  return {
    effectiveActiveSteps,
    primaryActiveStep,
    allTurnMetas,
    arenaMockups,
    roundGroups,
    currentRoundNumber,
    effectiveMaxRounds,
    currentRoundSidebarTurns,
  };
}

function useArenaTraceAndLifecycle(
  props: DiscussionArenaViewProps,
  manualRecoverySessionId: string | null,
) {
  const { t } = useTranslation();
  const deduplicatedActivities = useMemo(
    () => deduplicateLiveActivities(props.liveEvents),
    [props.liveEvents],
  );
  const liveReasoningSummary = useMemo(
    () => findLatestLiveEventText(props.liveEvents, (ev) => ev.reasoningSummary),
    [props.liveEvents],
  );
  const liveTextPreview = useMemo(
    () => findLatestLiveEventText(props.liveEvents, (ev) => ev.textPreview),
    [props.liveEvents],
  );
  const fallbackTrace = resolveArenaFallbackTrace(
    props.liveEvents,
    deduplicatedActivities,
    liveReasoningSummary,
    liveTextPreview,
  );
  const lifecycle = resolveArenaLifecycleFlags({
    running: props.running,
    sessionId: props.sessionId ?? null,
    sessionStatus: props.sessionStatus,
    result: props.result,
    conclusion: props.conclusion,
    steps: props.steps,
    unavailableMessage: props.unavailableMessage,
    stoppedByUser: props.stoppedByUser ?? false,
    pendingExtensionPresent: (props.pendingExtension ?? null) !== null,
    onResumeMultiparty: props.onResumeMultiparty,
    multiparty: props.multiparty,
    models: props.models,
    quotaExhaustedRole: props.quotaExhaustedRole ?? null,
    availabilityMap: props.availabilityMap,
    manualRecoverySessionId,
  });
  const recoveryResumeHandler = resolveLegacyRecoveryResumeHandler({
    isResumable: lifecycle.isResumable,
    legacyResumeHandler: props.onResumeDiscussion,
    hasMultipartyResumeHandler: props.onResumeMultiparty !== undefined,
    multiparty: props.multiparty,
    isStoppedByUser: lifecycle.isStoppedByUser,
    needsModelSwap: lifecycle.needsModelSwap,
    isManualRecoveryOpen: lifecycle.isManualRecoveryOpen,
  });
  const defaultPlanningProgress = buildDefaultPlanningProgress({
    models: props.models,
    effects: props.effects,
    turnCount: props.turns.length,
    preparingLabel: t('discussionArena.view.planningPreparing'),
  });

  return {
    lifecycle,
    recoveryResumeHandler,
    defaultPlanningProgress,
    resolveStepTrace: (stepIndex: number): DiscussionStepLiveTrace =>
      props.liveTracesByStep?.get(stepIndex) ?? fallbackTrace,
  };
}

function useArenaSidebarDerivations(
  props: DiscussionArenaViewProps,
  effectiveActiveSteps: ReturnType<typeof resolveEffectiveActiveSteps>,
  primaryActiveStep: ReturnType<typeof resolveEffectiveActiveSteps>[number] | null,
) {
  const { t } = useTranslation();
  const phaseStepper = useMemo(
    () =>
      buildDiscussionPhaseStepper({
        currentPhase: props.multiparty?.currentPhase,
        running: props.running,
        hasConclusion: props.conclusion !== undefined,
        steps: props.steps,
        activeStep: primaryActiveStep,
        turns: props.turns,
        t,
      }),
    [
      props.multiparty?.currentPhase,
      props.running,
      props.conclusion,
      props.steps,
      primaryActiveStep,
      props.turns,
      t,
    ],
  );
  const participantCards = useMemo(
    () =>
      buildDiscussionParticipantCards({
        models: props.models,
        effects: props.effects,
        appliedPersonas: props.appliedPersonas,
        assistants: props.assistants,
        multiparty: props.multiparty,
        activeSteps: effectiveActiveSteps,
        turns: props.turns,
        running: props.running,
        hasConclusion: props.conclusion !== undefined,
        t,
      }),
    [
      props.models,
      props.effects,
      props.appliedPersonas,
      props.assistants,
      props.multiparty,
      effectiveActiveSteps,
      props.turns,
      props.running,
      props.conclusion,
      t,
    ],
  );
  const focusedIssueBanner = useMemo(
    () =>
      resolveFocusedIssueBanner({ multiparty: props.multiparty, activeStep: primaryActiveStep }),
    [props.multiparty, primaryActiveStep],
  );
  const pendingQuestions = useMemo(
    () =>
      collectPendingQuestionCards({
        multiparty: props.multiparty,
        turns: props.turns,
        steps: props.steps,
        running: props.running,
        appliedPersonas: props.appliedPersonas,
        t,
      }),
    [props.multiparty, props.turns, props.steps, props.running, props.appliedPersonas, t],
  );
  const resolvedCompactions = useMemo(
    () => resolveDiscussionCompactionState(props.compactions),
    [props.compactions],
  );
  const citationSummary = useMemo(
    () => extractDiscussionSourcesByParticipant(props.turns, props.models),
    [props.turns, props.models],
  );

  return {
    phaseStepper,
    participantCards,
    focusedIssueBanner,
    pendingQuestions,
    resolvedCompactions,
    citationSummary,
  };
}

export function useDiscussionArenaDerivedData(
  props: DiscussionArenaViewProps,
  participantFilter: string,
  manualRecoverySessionId: string | null,
) {
  const roundData = useArenaRoundDerivations(props, participantFilter);
  const sidebarData = useArenaSidebarDerivations(
    props,
    roundData.effectiveActiveSteps,
    roundData.primaryActiveStep,
  );
  const traceData = useArenaTraceAndLifecycle(props, manualRecoverySessionId);
  return { ...roundData, ...sidebarData, ...traceData };
}
