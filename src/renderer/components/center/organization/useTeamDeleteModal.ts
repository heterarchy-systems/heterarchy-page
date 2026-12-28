import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import { describeOrganizationError } from '../organizationLedgerUi';
import type { OrganizationTeamActions } from '../organizationTeamExecution';

export interface TeamDeleteModalController {
  readonly canDelete: boolean;
  readonly target: NativeOrganizationTeam | null;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly requestDelete: (entry: NativeOrganizationTeam) => void;
  readonly cancel: () => void;
  readonly confirm: () => void;
}

export function useTeamDeleteModal(
  teams: readonly NativeOrganizationTeam[],
  readOnly: boolean,
  actions: OrganizationTeamActions,
  onDeletedTeam?: (teamId: string) => void,
  onTeamCascadeDeleted?: (teamId: string) => void,
): TeamDeleteModalController {
  const { t } = useTranslation();
  const [targetId, setTargetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Read from the ledger: a retry after a stale revision must send the reloaded one.
  const target = teams.find((entry) => entry.team.teamId === targetId) ?? null;
  const canDelete = !readOnly;

  const requestDelete = (entry: NativeOrganizationTeam): void => {
    if (!canDelete) return;
    setErrorMessage(null);
    setTargetId(entry.team.teamId);
  };

  const cancel = (): void => {
    if (busy) return;
    setErrorMessage(null);
    setTargetId(null);
  };

  const confirm = (): void => {
    if (target === null || busy) return;
    const teamId = target.team.teamId;
    const expectedRev = target.team.revision;
    setBusy(true);
    setErrorMessage(null);
    void actions
      .deleteTeam(teamId, expectedRev)
      .then(() => {
        setTargetId(null);
        onDeletedTeam?.(teamId);
        onTeamCascadeDeleted?.(teamId);
      })
      .catch((err: unknown) => {
        setErrorMessage(describeOrganizationError(t, err));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return { canDelete, target, busy, errorMessage, requestDelete, cancel, confirm };
}
