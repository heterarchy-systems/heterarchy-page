import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduledExecutionKind } from '../../api/types';
import { AlertIcon, OrganizationHierarchyIcon } from '../icons/MonolineIcons';
import { SCHEDULED_DISCUSSION_MIN_DEBATERS } from './organizationLedgerUi';
import type { ScheduleFormTeamChoice, ScheduleOrganizerChoice } from './scheduledFormHelpers';

const SELECT_CLASS =
  'w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal';

export interface ScheduledTeamTargetFieldsProps {
  readonly kind: ScheduledExecutionKind;
  readonly teamChoices: readonly ScheduleFormTeamChoice[];
  readonly organizerChoices?: readonly ScheduleOrganizerChoice[] | undefined;
  readonly teamId: string;
  readonly organizerProfileId?: string | undefined;
  readonly onTeamChange: (teamId: string) => void;
  readonly onOrganizerChange?: ((profileId: string) => void) | undefined;
}

/** Team and organizer a schedule runs as, from the project's organization ledger. */
export function ScheduledTeamTargetFields(props: ScheduledTeamTargetFieldsProps): ReactElement {
  const { t } = useTranslation();
  const selected = props.teamChoices.find((choice) => choice.teamId === props.teamId);
  const organizerChoices = props.organizerChoices ?? [];
  const debaters = selected?.discussionDebaters ?? null;
  const discussionBlocked =
    props.kind === 'discussion' && debaters !== null && debaters < SCHEDULED_DISCUSSION_MIN_DEBATERS;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

        {selected !== undefined && organizerChoices.length > 0 && props.onOrganizerChange !== undefined ? (
          <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
            {t('admin.scheduledForm.organizerLabel')}
            <select
              value={props.organizerProfileId ?? ''}
              onChange={(event) => props.onOrganizerChange?.(event.target.value)}
              className={SELECT_CLASS}
              data-testid="schedule-organizer-select"
            >
              <option value="">{t('admin.scheduledForm.organizerAuto')}</option>
              {organizerChoices.map((choice) => (
                <option key={choice.profileId} value={choice.profileId}>
                  {choice.selection !== null
                    ? `${choice.displayName} (${choice.role} · ${choice.selection.modelId})`
                    : `${choice.displayName} (${choice.role})`}
                </option>
              ))}
            </select>
          </label>
        ) : null}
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
