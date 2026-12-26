import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrganizationTeamOption } from './organizationTeamExecution';

export interface TeamStaffingSelectProps {
  readonly variant: 'composer' | 'handoff';
  readonly teams: readonly OrganizationTeamOption[];
  readonly selectedTeamId: string | null;
  readonly disabled: boolean;
  readonly onChange: ((teamId: string | null) => void) | undefined;
}

/** Shared organization team staffing selector for DAG launch composer and discussion handoff. */
export function TeamStaffingSelect({
  variant,
  teams,
  selectedTeamId,
  disabled,
  onChange,
}: TeamStaffingSelectProps): ReactElement {
  const { t } = useTranslation();
  const isHandoff = variant === 'handoff';
  const labelText = isHandoff
    ? t('discussionOutcome.handoffExec.teamStaffingLabel')
    : t('composer.teamStaffingLabel');
  const ariaLabel = isHandoff
    ? t('discussionOutcome.handoffExec.teamStaffingAria')
    : t('composer.teamStaffingAria');
  const autoLabel = isHandoff
    ? t('discussionOutcome.handoffExec.teamStaffingAuto')
    : t('composer.teamStaffingAuto');

  return (
    <label
      data-testid={isHandoff ? 'handoff-team-staffing-control' : 'composer-team-staffing-control'}
      className={
        isHandoff
          ? 'inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-0.5 text-[11px]'
          : 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] shrink-0'
      }
    >
      <span
        className={
          isHandoff
            ? 'font-medium text-[var(--muted-foreground)]'
            : 'text-[11px] font-semibold text-[var(--muted-foreground)] whitespace-nowrap'
        }
      >
        {labelText}
      </span>
      <select
        data-testid={isHandoff ? 'handoff-team-staffing-select' : 'composer-team-staffing-select'}
        aria-label={ariaLabel}
        value={selectedTeamId ?? ''}
        disabled={disabled || onChange === undefined}
        onChange={(event) => {
          const next = event.target.value.trim();
          onChange?.(next.length > 0 ? next : null);
        }}
        className={
          isHandoff
            ? 'bg-transparent font-medium text-[var(--foreground)] focus:outline-none disabled:opacity-50'
            : 'bg-transparent text-[11px] font-medium text-[var(--foreground)] focus:outline-none disabled:opacity-50 max-w-44 truncate'
        }
      >
        <option value="">{autoLabel}</option>
        {teams.map((team) => {
          if (isHandoff) {
            return (
              <option key={team.teamId} value={team.teamId}>
                {t('composer.teamStaffingMembers', { name: team.name, count: team.activeMemberCount })}
              </option>
            );
          }
          const eligible = team.activeMemberCount > 0 && team.launchable;
          return (
            <option key={team.teamId} value={team.teamId} disabled={!eligible}>
              {eligible
                ? t('composer.teamStaffingMembers', { name: team.name, count: team.activeMemberCount })
                : t('composer.teamStaffingNeedsMembers', { name: team.name })}
            </option>
          );
        })}
      </select>
    </label>
  );
}
