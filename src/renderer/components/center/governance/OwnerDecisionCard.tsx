import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnerDecision, OwnerResolution } from '../../../api/organizationSuccessionTypes';
import { DecisionCard, type DecisionOption } from './DecisionCard';
import { DECISION_KIND_KEYS, RESOLUTION_KEYS, resolutionOptions } from './successionText';
import type { TeamGovernanceActions } from './useTeamGovernance';

/** Answers that change who leads the team for good or for an open-ended time ask once more. */
const CONFIRM_TITLE_KEYS: Partial<Record<OwnerResolution, 'organizationGovernance.decision.keepConfirmTitle' | 'organizationGovernance.review.replaceConfirmTitle'>> = {
  KEEP_ORCHESTRATOR: 'organizationGovernance.decision.keepConfirmTitle',
  REPLACE: 'organizationGovernance.review.replaceConfirmTitle',
};

/**
 * An open owner decision of a team: what happened, and the answers its kind allows, each with what it does.
 * A kind with its own facts passes a question as the heading and the facts as the body.
 */
export function OwnerDecisionCard(props: {
  readonly decision: OwnerDecision;
  /** The organization is active, so the owner may answer. */
  readonly actionable: boolean;
  readonly actions: TeamGovernanceActions;
  readonly heading?: string;
  readonly body?: ReactNode;
  /** Shown after the answers, e.g. what happens if nothing is chosen. */
  readonly footer?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { decision } = props;
  const options = resolutionOptions(decision.kind).map((option): DecisionOption<OwnerResolution> => {
    const confirmKey = CONFIRM_TITLE_KEYS[option.resolution];
    return {
      resolution: option.resolution,
      label: t(RESOLUTION_KEYS[option.resolution]),
      consequence: t(option.consequenceKey),
      confirmTitle: confirmKey === undefined ? null : t(confirmKey),
      danger: option.resolution === 'REPLACE',
    };
  });
  return (
    <DecisionCard
      decisionId={decision.decisionId}
      openedAtMs={decision.openedAtMs}
      heading={props.heading ?? t('organizationGovernance.decision.title')}
      body={props.body ?? <p className="text-xs text-[var(--foreground)] leading-relaxed">{t(DECISION_KIND_KEYS[decision.kind])}</p>}
      options={options}
      actionable={props.actionable}
      onAnswer={(resolution) => props.actions.resolveOwnerDecision(decision, resolution)}
      footer={props.footer}
    />
  );
}
