import { useMemo, useState } from 'react';
import type { NativeOrganization } from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/types';
import {
  resolveFormTeamChoices,
  type ScheduleFormTeamChoice,
  type ScheduleOrganizationSource,
} from './scheduledFormHelpers';

export interface ScheduleTeamTargetState {
  readonly organizationChoices: readonly NativeOrganization[];
  readonly organizationId: string;
  readonly onOrganizationChange: (organizationId: string) => void;
  readonly teamChoices: readonly ScheduleFormTeamChoice[];
  readonly teamId: string;
  readonly onTeamChange: (teamId: string) => void;
}

/**
 * Organization/team chosen in the schedule form. Until the user picks one, the organization follows the
 * Organization screen's selection; picking another one loads its ledger through the same owner.
 */
export function useScheduleTeamTarget(
  source: ScheduleOrganizationSource | undefined,
  editingJob: ScheduledJobItem | null | undefined,
  initial: { readonly organizationId: string; readonly teamId: string },
): ScheduleTeamTargetState {
  const [pickedOrganizationId, setPickedOrganizationId] = useState(initial.organizationId);
  const [teamId, setTeamId] = useState(initial.teamId);
  const organizationId =
    pickedOrganizationId !== '' ? pickedOrganizationId : (source?.selectedOrganizationId ?? '');
  const organizations = source?.organizations ?? null;
  const ledger = source?.ledger ?? null;

  const organizationChoices = useMemo(
    () =>
      (organizations ?? []).filter(
        (organization) =>
          organization.state === 'ACTIVE' || organization.organizationId === organizationId,
      ),
    [organizations, organizationId],
  );
  const teamChoices = useMemo(
    () => resolveFormTeamChoices(ledger, organizationId, editingJob),
    [ledger, organizationId, editingJob],
  );

  return {
    organizationChoices,
    organizationId,
    onOrganizationChange: (nextOrganizationId) => {
      setPickedOrganizationId(nextOrganizationId);
      setTeamId('');
      if (nextOrganizationId !== '') source?.selectOrganization(nextOrganizationId);
    },
    teamChoices,
    teamId,
    onTeamChange: setTeamId,
  };
}
