import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { AlertIcon, RefreshIcon } from '../../icons/MonolineIcons';
import type { MissionActionState } from './useMissionAction';

/** Error of the last action, with "Try again" when the server did not confirm a possible commit. */
export function MissionActionFeedback({ state }: { readonly state: MissionActionState }): ReactElement | null {
  const { t } = useTranslation();
  if (state.error === null) return null;
  return (
    <div role="alert" className="flex flex-wrap items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
      <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <span className="flex-1 min-w-0">{state.error}</span>
      {state.unconfirmed ? (
        <button type="button" disabled={state.busy} onClick={state.retry} className={TW_BTN_SECONDARY}>
          <RefreshIcon className="w-3.5 h-3.5" />
          <span>{t('organizationMission.action.tryAgain')}</span>
        </button>
      ) : null}
    </div>
  );
}
