import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganization } from '../../api/nativeOrganizationTypes';
import type { ScheduledExecutionKind } from '../../api/types';
import { AlertIcon, OrganizationHierarchyIcon } from '../icons/MonolineIcons';
import { SCHEDULED_DISCUSSION_MIN_DEBATERS } from './organizationLedgerUi';
import type { ScheduleFormTeamChoice } from './scheduledFormHelpers';

const SELECT_CLASS =
  'w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal';

export interface ScheduledTeamTargetFieldsProps {
  readonly kind: ScheduledExecutionKind;
  readonly organizations: readonly NativeOrganization[];
  readonly organizationId: string;
  readonly onOrganizationChange: (organizationId: string) => void;
  readonly teamChoices: readonly ScheduleFormTeamChoice[];
  readonly teamId: string;
  readonly onTeamChange: (teamId: string) => void;
}

/** Organization and team a schedule runs as; the team comes from the chosen organization's ledger. */
export function ScheduledTeamTargetFields(props: ScheduledTeamTargetFieldsProps): ReactElement {
  const { t } = useTranslation();
  const selected = props.teamChoices.find((choice) => choice.teamId === props.teamId);
  const debaters = selected?.discussionDebaters ?? null;
  const discussionBlocked =
    props.kind === 'discussion' && debaters !== null && debaters < SCHEDULED_DISCUSSION_MIN_DEBATERS;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {props.organizations.length > 0 ? (
          <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
            {t('admin.scheduledForm.organizationLabel')}
            <select
              value={props.organizationId}
              onChange={(event) => props.onOrganizationChange(event.target.value)}
              className={SELECT_CLASS}
            >
              {props.organizationId === '' ? (
                <option value="">{t('admin.scheduledForm.chooseOrganization')}</option>
              ) : null}
              {props.organizations.map((organization) => (
                <option key={organization.organizationId} value={organization.organizationId}>
                  {organization.displayName}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('admin.scheduledForm.teamLabel')}
          <select
            value={props.teamId}
            onChange={(event) => props.onTeamChange(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">{t('admin.scheduledForm.noTeam')}</option>
            {props.teamChoices.map((choice) => (
              <option key={choice.teamId} value={choice.teamId}>
                {choice.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selected !== undefined ? (
        <p className="flex items-center gap-1.5 text-xs text-[var(--link)]">
          <OrganizationHierarchyIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{t('admin.scheduledForm.teamConveneHint')}</span>
        </p>
      ) : null}

      {discussionBlocked ? (
        <p
          role="status"
          data-testid="schedule-team-debater-warning"
          className="flex items-start gap-1.5 px-3 py-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)] text-xs text-[var(--warning)]"
        >
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            {t('admin.scheduledForm.teamDebatersShort', {
              count: debaters,
              min: SCHEDULED_DISCUSSION_MIN_DEBATERS,
            })}
          </span>
        </p>
      ) : null}
    </div>
  );
}
