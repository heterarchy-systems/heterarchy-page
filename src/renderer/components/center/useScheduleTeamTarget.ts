import { useMemo, useState } from 'react';
import type { ScheduledJobItem } from '../../api/types';
import type { AgentProfileView } from '../types/uiModels';
import {
  resolveFormOrganizerChoices,
  resolveFormTeamChoices,
  type ScheduleFormTeamChoice,
  type ScheduleOrganizationSource,
  type ScheduleOrganizerChoice,
} from './scheduledFormHelpers';

export interface ScheduleTeamTargetState {
  readonly teamChoices: readonly ScheduleFormTeamChoice[];
  readonly organizerChoices: readonly ScheduleOrganizerChoice[];
  readonly teamId: string;
  readonly organizerProfileId: string;
  readonly onTeamChange: (teamId: string) => void;
  readonly onOrganizerChange: (profileId: string) => void;
}

/** Team and organizer chosen in the schedule form; the organization is always the project's own. */
export function useScheduleTeamTarget(
  source: ScheduleOrganizationSource | undefined,
  editingJob: ScheduledJobItem | null | undefined,
  initialTeamId: string,
  initialOrganizerProfileId = '',
  profiles?: readonly AgentProfileView[],
): ScheduleTeamTargetState {
  const [teamId, setTeamId] = useState(initialTeamId);
  const [organizerProfileId, setOrganizerProfileId] = useState(initialOrganizerProfileId);
  const ledger = source?.ledger ?? null;
  const organizationId = ledger?.organization.organizationId ?? '';
  const teamChoices = useMemo(
    () => resolveFormTeamChoices(ledger, organizationId, editingJob),
    [ledger, organizationId, editingJob],
  );
  const organizerChoices = useMemo(
    () => resolveFormOrganizerChoices(ledger, teamId, profiles, editingJob),
    [ledger, teamId, profiles, editingJob],
  );
  const handleTeamChange = (nextTeamId: string): void => {
    setTeamId(nextTeamId);
    if (nextTeamId.trim().length === 0) {
      setOrganizerProfileId('');
      return;
    }
    const nextChoices = resolveFormOrganizerChoices(ledger, nextTeamId, profiles, editingJob);
    if (!nextChoices.some((item) => item.profileId === organizerProfileId)) {
      setOrganizerProfileId('');
    }
  };
  return {
    teamChoices,
    organizerChoices,
    teamId,
    organizerProfileId,
    onTeamChange: handleTeamChange,
    onOrganizerChange: setOrganizerProfileId,
  };
}
