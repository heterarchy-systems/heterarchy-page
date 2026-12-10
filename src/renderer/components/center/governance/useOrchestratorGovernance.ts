import { useMemo } from 'react';
import type {
  OrchestratorAdvanceResult,
  OrchestratorDecision,
  OrchestratorGovernance,
  OrchestratorMotion,
  OrchestratorResolution,
  OrchestratorSelection,
} from '../../../api/orchestratorGovernanceTypes';
import { orchestratorToShow } from './orchestratorRules';
import { useGovernanceReads, type GovernanceReads, type GovernanceSource } from './useGovernanceReads';
import type { OrganizationGovernanceAccess } from './useTeamGovernance';

export interface OrchestratorGovernanceActions {
  /** The owner asks the team leaders to vote on the Orchestrator, with optional grounds. */
  readonly openRecall: (expectedSeatRevision: number, grounds: string | null) => Promise<void>;
  /** Runs the organization's governance steps that are due now. */
  readonly advance: () => Promise<OrchestratorAdvanceResult>;
  /** Answers an open decision; `participationId` is the appointed candidate for APPOINT, else null. */
  readonly resolve: (decision: OrchestratorDecision, resolution: OrchestratorResolution, participationId: string | null) => Promise<void>;
}

export interface OrchestratorGovernanceController
  extends Omit<GovernanceReads<OrchestratorGovernance, OrchestratorMotion, OrchestratorSelection>, 'mutate'> {
  readonly actions: OrchestratorGovernanceActions;
}

/**
 * Organization-level governance of one organization: the Orchestrator's seat, the leaders' vote on it, the
 * selection of its successor and the owner's decisions. Read like a team's (on entering, on Refresh, after
 * every command and on the panel's polling tick); nothing is applied optimistically.
 */
export function useOrchestratorGovernance(access: OrganizationGovernanceAccess, organizationId: string): OrchestratorGovernanceController {
  const { reader, commands } = access;
  const source = useMemo(
    (): GovernanceSource<OrchestratorGovernance, OrchestratorMotion, OrchestratorSelection> => ({
      readState: (signal) => reader.getOrchestratorGovernance(organizationId, signal),
      onState: () => undefined,
      toShow: orchestratorToShow,
      readMotion: (id, signal) => reader.getOrchestratorMotion(organizationId, id, signal),
      readSelection: (id, signal) => reader.getOrchestratorSelection(organizationId, id, signal),
      motionId: (motion) => motion.motionId,
      selectionId: (selection) => selection.selectionId,
    }),
    [reader, organizationId],
  );
  const { mutate, ...rest } = useGovernanceReads(source);
  const { onMutationSettled } = access;
  const actions: OrchestratorGovernanceActions = {
    openRecall: async (revision, grounds) => {
      try {
        await mutate((signal) => commands.openOrchestratorRecall(organizationId, revision, grounds, signal));
      } finally {
        onMutationSettled?.();
      }
    },
    advance: async () => {
      try {
        return (await mutate((signal) => commands.advanceOrchestrator(organizationId, signal))).advance;
      } finally {
        onMutationSettled?.();
      }
    },
    resolve: async (decision, resolution, participationId) => {
      try {
        await mutate((signal) => commands.resolveOrchestratorDecision(organizationId, decision, resolution, participationId, signal));
      } finally {
        onMutationSettled?.();
      }
    },
  };
  return { ...rest, actions };
}
