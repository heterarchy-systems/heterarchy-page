import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { useMissionAction } from '../missions/useMissionAction';
import { describeSuccessionError } from './governanceErrors';

/**
 * "Run due steps now" for a team or for the organization. It never moves a deadline and never writes anyone's
 * opinion, ballot, statement or judgment; `run` returns what it did, in words.
 */
export function GovernanceAdvance({ hint, run }: { readonly hint: string; readonly run: () => Promise<string> }): ReactElement {
  const { t } = useTranslation();
  const action = useMissionAction(describeSuccessionError);
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex-1 min-w-0 text-[11px] text-[var(--muted-foreground)] leading-relaxed">{hint}</p>
        <button
          type="button"
          disabled={action.busy}
          onClick={() => {
            setResult(null);
            action.run(async () => {
              setResult(await run());
            });
          }}
          className={TW_BTN_SECONDARY}
        >
          {t('organizationGovernance.advance.action')}
        </button>
      </div>
      {result !== null ? <p role="status" data-testid="advance-result" className="text-xs text-[var(--foreground)]">{result}</p> : null}
      <MissionActionFeedback state={action} />
    </div>
  );
}
