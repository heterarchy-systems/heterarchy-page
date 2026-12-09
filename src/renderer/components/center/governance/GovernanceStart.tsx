import { useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import { RECALL_GROUNDS_MAX } from '../../../api/organizationGovernanceWire';
import { TW_BTN_PRIMARY, TW_CARD, TW_FIELD_LABEL, TW_INPUT } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { MissionConfirmDialog } from '../missions/MissionConfirmDialog';
import type { ParticipantNamer } from '../missions/missionPeople';
import { useMissionAction } from '../missions/useMissionAction';
import { describeGovernanceError } from './governanceErrors';
import type { GovernanceAvailability } from './governanceRules';
import type { TeamGovernanceActions } from './useTeamGovernance';

interface StartProps {
  readonly leadership: NativeTeamLeadership;
  readonly availability: GovernanceAvailability;
  readonly nameOf: ParticipantNamer;
  readonly actions: TeamGovernanceActions;
}

/**
 * The owner asks the team to vote on its leader: the agents each give one opinion, then vote. The owner may
 * write why; nobody votes here.
 */
function RecallStart(props: StartProps & { readonly lockedUntilMs: number | null }): ReactElement {
  const { t } = useTranslation();
  const groundsId = useId();
  const [confirming, setConfirming] = useState(false);
  const [grounds, setGrounds] = useState('');
  const action = useMissionAction(describeGovernanceError);
  const { leadership } = props;
  const name =
    leadership.leaderParticipationId === null ? '' : props.nameOf(leadership.leaderParticipationId, leadership.leaderProfileId);
  const locked = props.lockedUntilMs !== null;
  return (
    <section aria-label={t('organizationGovernance.start.recallTitle')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.start.recallTitle')}</h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.start.recallBody', { name })}</p>
      </div>
      <div className="space-y-1">
        <label htmlFor={groundsId} className={TW_FIELD_LABEL}>{t('organizationGovernance.start.groundsLabel')}</label>
        <textarea
          id={groundsId}
          rows={2}
          maxLength={RECALL_GROUNDS_MAX}
          value={grounds}
          disabled={locked || action.busy}
          onChange={(event) => { setGrounds(event.target.value); }}
          placeholder={t('organizationGovernance.start.groundsPlaceholder')}
          className={`${TW_INPUT} resize-none`}
        />
      </div>
      <MissionActionFeedback state={action} />
      <div className="flex justify-end">
        <button type="button" disabled={locked || action.busy} onClick={() => { setConfirming(true); }} className={TW_BTN_PRIMARY}>
          {props.lockedUntilMs !== null
            ? t('organizationGovernance.start.recallLockedAction', { time: formatDateTime(props.lockedUntilMs) })
            : t('organizationGovernance.start.recallAction')}
        </button>
      </div>
      {confirming ? (
        <MissionConfirmDialog
          title={t('organizationGovernance.start.recallConfirmTitle', { name })}
          body={t('organizationGovernance.start.recallConfirmBody', { name })}
          confirmLabel={t('organizationGovernance.start.recallAction')}
          busy={action.busy}
          onCancel={() => { setConfirming(false); }}
          onConfirm={() => {
            setConfirming(false);
            action.run(() => props.actions.openRecall(leadership.revision, grounds), () => { setGrounds(''); });
          }}
        />
      ) : null}
    </section>
  );
}

/** What can be opened now for this team, or in plain words why nothing can. */
export function GovernanceStart(props: StartProps): ReactElement | null {
  const { t } = useTranslation();
  const { availability } = props;
  switch (availability.kind) {
    case 'motionOpen':
    case 'reviewOpen':
    case 'succession':
      return null;
    case 'recall':
      return <RecallStart {...props} lockedUntilMs={null} />;
    case 'recallLocked':
      return <RecallStart {...props} lockedUntilMs={availability.untilMs} />;
    case 'neverLed':
    case 'none':
      return (
        <p className={`${TW_CARD} px-5 py-4 text-xs text-[var(--muted-foreground)] leading-relaxed`}>
          {t(availability.kind === 'neverLed' ? 'organizationGovernance.start.neverLed' : 'organizationGovernance.start.none')}
        </p>
      );
  }
}
