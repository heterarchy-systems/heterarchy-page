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
  readOnly: boolean,
  actions: OrganizationTeamActions,
  onDeletedTeam?: (teamId: string) => void,
  onTeamCascadeDeleted?: (teamId: string) => void,
): TeamDeleteModalController {
  const { t } = useTranslation();
  const [target, setTarget] = useState<NativeOrganizationTeam | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const deleteFn = actions.deleteTeam;
  const canDelete = !readOnly && deleteFn !== undefined;

  const requestDelete = (entry: NativeOrganizationTeam): void => {
    if (!canDelete) return;
    setErrorMessage(null);
    setTarget(entry);
  };

  const cancel = (): void => {
    if (busy) return;
    setErrorMessage(null);
    setTarget(null);
  };

  const confirm = (): void => {
    if (target === null || deleteFn === undefined || busy) return;
    const teamId = target.team.teamId;
    const expectedRev = target.team.revision;
    setBusy(true);
    setErrorMessage(null);
    void deleteFn(teamId, expectedRev)
      .then(() => {
        setTarget(null);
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
