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

/** The words of a grounds request: the card, its action, and the confirmation. */
export interface GroundsRequestText {
  readonly title: string;
  readonly body: string;
  readonly action: string;
  /** Replaces the action label while a request cannot be made yet. */
  readonly lockedAction: string | null;
  readonly confirmTitle: string;
  readonly confirmBody: string;
}

/**
 * The owner asks the agents to give one opinion each, then vote. The owner may write why; nobody votes
 * here, and the request is confirmed once more before it is sent.
 */
export function GroundsRequestCard({ text, onSubmit }: {
  readonly text: GroundsRequestText;
  readonly onSubmit: (grounds: string) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const groundsId = useId();
  const [confirming, setConfirming] = useState(false);
  const [grounds, setGrounds] = useState('');
  const action = useMissionAction(describeGovernanceError);
  const locked = text.lockedAction !== null;
  return (
    <section aria-label={text.title} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{text.title}</h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{text.body}</p>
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
          {text.lockedAction ?? text.action}
        </button>
      </div>
      {confirming ? (
        <MissionConfirmDialog
          title={text.confirmTitle}
          body={text.confirmBody}
          confirmLabel={text.action}
          busy={action.busy}
          onCancel={() => { setConfirming(false); }}
          onConfirm={() => {
            setConfirming(false);
            action.run(() => onSubmit(grounds), () => { setGrounds(''); });
          }}
        />
      ) : null}
    </section>
  );
}

/** The owner asks the team to vote on its leader. */
function RecallStart(props: StartProps & { readonly lockedUntilMs: number | null }): ReactElement {
  const { t } = useTranslation();
  const { leadership } = props;
  const name =
    leadership.leaderParticipationId === null ? '' : props.nameOf(leadership.leaderParticipationId, leadership.leaderProfileId);
  const text: GroundsRequestText = {
    title: t('organizationGovernance.start.recallTitle'),
    body: t('organizationGovernance.start.recallBody', { name }),
    action: t('organizationGovernance.start.recallAction'),
    lockedAction: props.lockedUntilMs === null ? null : t('organizationGovernance.start.recallLockedAction', { time: formatDateTime(props.lockedUntilMs) }),
    confirmTitle: t('organizationGovernance.start.recallConfirmTitle', { name }),
    confirmBody: t('organizationGovernance.start.recallConfirmBody', { name }),
  };
  return <GroundsRequestCard text={text} onSubmit={(grounds) => props.actions.openRecall(leadership.revision, grounds)} />;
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
