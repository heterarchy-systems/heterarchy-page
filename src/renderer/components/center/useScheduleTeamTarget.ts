import { useMemo, useState } from 'react';
import type { ScheduledJobItem } from '../../api/types';
import {
  resolveFormTeamChoices,
  type ScheduleFormTeamChoice,
  type ScheduleOrganizationSource,
} from './scheduledFormHelpers';

export interface ScheduleTeamTargetState {
  readonly teamChoices: readonly ScheduleFormTeamChoice[];
  readonly teamId: string;
  readonly onTeamChange: (teamId: string) => void;
}

/** Team chosen in the schedule form; the organization is always the project's own. */
export function useScheduleTeamTarget(
  source: ScheduleOrganizationSource | undefined,
  editingJob: ScheduledJobItem | null | undefined,
  initialTeamId: string,
): ScheduleTeamTargetState {
  const [teamId, setTeamId] = useState(initialTeamId);
  const ledger = source?.ledger ?? null;
  const organizationId = ledger?.organization.organizationId ?? '';
  const teamChoices = useMemo(
    () => resolveFormTeamChoices(ledger, organizationId, editingJob),
    [ledger, organizationId, editingJob],
  );
  return { teamChoices, teamId, onTeamChange: setTeamId };
}
