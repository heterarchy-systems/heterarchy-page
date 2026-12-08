import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationTeam, NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import { TW_BTN_PRIMARY, TW_CARD, TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { MissionConfirmDialog } from '../missions/MissionConfirmDialog';
import type { ParticipantNamer } from '../missions/missionPeople';
import { useMissionAction } from '../missions/useMissionAction';
import { describeGovernanceError } from './governanceErrors';
import type { GovernanceAvailability } from './governanceRules';
import type { TeamGovernanceActions } from './useTeamGovernance';

interface StartProps {
  readonly entry: NativeOrganizationTeam;
  readonly leadership: NativeTeamLeadership;
  readonly availability: GovernanceAvailability;
  readonly nameOf: ParticipantNamer;
  readonly actions: TeamGovernanceActions;
}

function RecallStart(props: StartProps & { readonly lockedUntilMs: number | null }): ReactElement {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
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
          danger
          busy={action.busy}
          onCancel={() => { setConfirming(false); }}
          onConfirm={() => {
            setConfirming(false);
            action.run(() => props.actions.openRecall(leadership.revision));
          }}
        />
      ) : null}
    </section>
  );
}

function ElectionStart(props: StartProps): ReactElement {
  const { t } = useTranslation();
  const [nominee, setNominee] = useState('');
  const action = useMissionAction(describeGovernanceError);
  const { members } = props.entry;
  const valid = members.some((member) => member.participationId === nominee);
  return (
    <form
      aria-label={t('organizationGovernance.start.electionTitle')}
      className={`${TW_CARD} p-5 space-y-3`}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) action.run(() => props.actions.openSuccessorElection(props.leadership.revision, nominee));
      }}
    >
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.start.electionTitle')}</h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.start.electionBody')}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationGovernance.start.provisional')}</p>
      </div>
      {members.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.start.noMembers')}</p>
      ) : (
        <label className="block w-64 space-y-1">
          <span className={TW_FIELD_LABEL}>{t('organizationGovernance.start.nomineeLabel')}</span>
          <select value={nominee} onChange={(event) => { setNominee(event.target.value); }} className={TW_INPUT_COMPACT}>
            <option value="">{t('organizationGovernance.start.chooseNominee')}</option>
            {members.map((member) => (
              <option key={member.participationId} value={member.participationId}>
                {props.nameOf(member.participationId, member.profileId)}
              </option>
            ))}
          </select>
        </label>
      )}
      <MissionActionFeedback state={action} />
      <div className="flex justify-end">
        <button type="submit" disabled={!valid || action.busy} className={TW_BTN_PRIMARY}>
          {t('organizationGovernance.start.electionAction')}
        </button>
      </div>
    </form>
  );
}

/** What can be opened now for this team, or in plain words why nothing can. */
export function GovernanceStart(props: StartProps): ReactElement | null {
  const { t } = useTranslation();
  const { availability } = props;
  switch (availability.kind) {
    case 'motionOpen':
      return null;
    case 'recall':
      return <RecallStart {...props} lockedUntilMs={null} />;
    case 'recallLocked':
      return <RecallStart {...props} lockedUntilMs={availability.untilMs} />;
    case 'election':
      return <ElectionStart {...props} />;
    case 'neverLed':
    case 'none':
      return (
        <p className={`${TW_CARD} px-5 py-4 text-xs text-[var(--muted-foreground)] leading-relaxed`}>
          {t(availability.kind === 'neverLed' ? 'organizationGovernance.start.neverLed' : 'organizationGovernance.start.none')}
        </p>
      );
  }
}
