import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GovernanceAdvanceResult } from '../../../api/organizationGovernanceTypes';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { useMissionAction } from '../missions/useMissionAction';
import { describeSuccessionError } from './governanceErrors';
import { advanceSummary } from './governanceText';
import type { TeamGovernanceActions } from './useTeamGovernance';

/**
 * "Run due steps now" for the team: release, signals, recall, selection, in that order. It never moves a
 * deadline and never writes anyone's opinion, ballot, statement or judgment.
 */
export function GovernanceAdvance({ actions }: { readonly actions: TeamGovernanceActions }): ReactElement {
  const { t } = useTranslation();
  const action = useMissionAction(describeSuccessionError);
  const [result, setResult] = useState<GovernanceAdvanceResult | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex-1 min-w-0 text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.advance.hint')}</p>
        <button
          type="button"
          disabled={action.busy}
          onClick={() => {
            setResult(null);
            action.run(async () => {
              setResult(await actions.advance());
            });
          }}
          className={TW_BTN_SECONDARY}
        >
          {t('organizationGovernance.advance.action')}
        </button>
      </div>
      {result !== null ? (
        <p role="status" data-testid="advance-result" className="text-xs text-[var(--foreground)]">{advanceSummary(t, result)}</p>
      ) : null}
      <MissionActionFeedback state={action} />
    </div>
  );
}
