import { useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnerDecision, OwnerResolution } from '../../../api/organizationSuccessionTypes';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { MissionConfirmDialog } from '../missions/MissionConfirmDialog';
import { useMissionAction } from '../missions/useMissionAction';
import { describeSuccessionError } from './governanceErrors';
import { ownerDecisionElementId } from './governanceView';
import { DECISION_KIND_KEYS, RESOLUTION_KEYS, resolutionOptions, type ResolutionOption } from './successionText';
import type { TeamGovernanceActions } from './useTeamGovernance';

/** Answers that change who leads the team for good or for an open-ended time ask once more. */
const CONFIRM_TITLE_KEYS: Partial<Record<OwnerResolution, 'organizationGovernance.decision.keepConfirmTitle' | 'organizationGovernance.review.replaceConfirmTitle'>> = {
  KEEP_ORCHESTRATOR: 'organizationGovernance.decision.keepConfirmTitle',
  REPLACE: 'organizationGovernance.review.replaceConfirmTitle',
};

/**
 * An open owner decision: what happened, and the answers its kind allows, each with what it does. The
 * server's refusal (for example a decision already made) is shown as is. A kind with its own facts passes a
 * question as the heading and the facts as the body.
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
  const action = useMissionAction(describeSuccessionError);
  const [confirming, setConfirming] = useState<ResolutionOption | null>(null);
  const { decision } = props;
  const heading = props.heading ?? t('organizationGovernance.decision.title');
  const answer = (option: ResolutionOption): void => {
    action.run(() => props.actions.resolveOwnerDecision(decision, option.resolution));
  };
  return (
    <div
      id={ownerDecisionElementId(decision.decisionId)}
      tabIndex={-1}
      role="group"
      aria-label={heading}
      data-testid="owner-decision"
      className="space-y-3 px-3.5 py-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--warning)]"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-xs font-semibold text-[var(--foreground)]">{heading}</h4>
          <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
            {t('organizationGovernance.decision.openedAt', { time: formatDateTime(decision.openedAtMs) })}
          </span>
        </div>
        {props.body ?? <p className="text-xs text-[var(--foreground)] leading-relaxed">{t(DECISION_KIND_KEYS[decision.kind])}</p>}
      </div>
      <ul className="space-y-2">
        {resolutionOptions(decision.kind).map((option) => (
          <li key={option.resolution} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              disabled={!props.actionable || action.busy}
              onClick={() => {
                if (CONFIRM_TITLE_KEYS[option.resolution] !== undefined) setConfirming(option);
                else answer(option);
              }}
              className={TW_BTN_SECONDARY}
            >
              {t(RESOLUTION_KEYS[option.resolution])}
            </button>
            <span className="flex-1 min-w-0 text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t(option.consequenceKey)}</span>
          </li>
        ))}
      </ul>
      {props.footer}
      <MissionActionFeedback state={action} />
      {confirming !== null ? (
        <MissionConfirmDialog
          title={t(CONFIRM_TITLE_KEYS[confirming.resolution] ?? 'organizationGovernance.decision.keepConfirmTitle')}
          body={t(confirming.consequenceKey)}
          confirmLabel={t(RESOLUTION_KEYS[confirming.resolution])}
          danger={confirming.resolution === 'REPLACE'}
          busy={action.busy}
          onCancel={() => {
            setConfirming(null);
          }}
          onConfirm={() => {
            setConfirming(null);
            answer(confirming);
          }}
        />
      ) : null}
    </div>
  );
}
