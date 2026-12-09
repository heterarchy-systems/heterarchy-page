import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnerDecision } from '../../../api/organizationSuccessionTypes';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { MissionConfirmDialog } from '../missions/MissionConfirmDialog';
import { useMissionAction } from '../missions/useMissionAction';
import { describeSuccessionError } from './governanceErrors';
import { DECISION_KIND_KEYS, RESOLUTION_KEYS, resolutionOptions, type ResolutionOption } from './successionText';
import type { TeamGovernanceActions } from './useTeamGovernance';

/**
 * An open owner decision: what happened, and the answers its kind allows, each with what it does. Keeping
 * the Orchestrator changes who leads the team for an open-ended time, so it asks once more. The server's
 * refusal (for example a decision already made) is shown as is.
 */
export function OwnerDecisionCard(props: {
  readonly decision: OwnerDecision;
  /** The organization is active, so the owner may answer. */
  readonly actionable: boolean;
  readonly actions: TeamGovernanceActions;
}): ReactElement {
  const { t } = useTranslation();
  const action = useMissionAction(describeSuccessionError);
  const [confirming, setConfirming] = useState<ResolutionOption | null>(null);
  const { decision } = props;
  const answer = (option: ResolutionOption): void => {
    action.run(() => props.actions.resolveOwnerDecision(decision, option.resolution));
  };
  return (
    <div role="group" aria-label={t('organizationGovernance.decision.title')} data-testid="owner-decision" className="space-y-3 px-3.5 py-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)]">
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organizationGovernance.decision.title')}</h4>
          <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
            {t('organizationGovernance.decision.openedAt', { time: formatDateTime(decision.openedAtMs) })}
          </span>
        </div>
        <p className="text-xs text-[var(--foreground)] leading-relaxed">{t(DECISION_KIND_KEYS[decision.kind])}</p>
      </div>
      <ul className="space-y-2">
        {resolutionOptions(decision.kind).map((option) => (
          <li key={option.resolution} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              disabled={!props.actionable || action.busy}
              onClick={() => {
                if (option.resolution === 'KEEP_ORCHESTRATOR') setConfirming(option);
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
      <MissionActionFeedback state={action} />
      {confirming !== null ? (
        <MissionConfirmDialog
          title={t('organizationGovernance.decision.keepConfirmTitle')}
          body={t(confirming.consequenceKey)}
          confirmLabel={t(RESOLUTION_KEYS[confirming.resolution])}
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
