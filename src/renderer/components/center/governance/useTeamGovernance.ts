import { useEffect, useMemo, useRef } from 'react';
import type { GatewayClient } from '../../../api/gatewayClient';
import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type { GovernanceTeamScope, OrganizationGovernanceCommands } from '../../../api/organizationGovernanceCommands';
import type {
  GovernanceAdvanceResult,
  OrganizationMotion,
  OrganizationTeamGovernance,
} from '../../../api/organizationGovernanceTypes';
import type { OwnerDecision, OwnerResolution, SuccessorSelection } from '../../../api/organizationSuccessionTypes';
import { motionToShow } from './governanceRules';
import { selectionToShow } from './successionRules';
import { useGovernanceReads, type GovernanceReads, type GovernanceSource, type Mutate } from './useGovernanceReads';

export type OrganizationGovernanceReader = Pick<
  GatewayClient,
  | 'getOrganizationTeamGovernance'
  | 'getOrganizationMotion'
  | 'getOrganizationSuccessorSelection'
  | 'getOrchestratorGovernance'
  | 'getOrchestratorMotion'
  | 'getOrchestratorSelection'
>;

/** Governance capabilities owned for the app lifetime by the organization controller. */
export interface OrganizationGovernanceAccess {
  readonly reader: OrganizationGovernanceReader;
  readonly commands: OrganizationGovernanceCommands;
  /** Shows a leadership the server just returned in the Teams and Leadership views. */
  readonly applyTeamLeadership: (teamId: string, leadership: NativeTeamLeadership) => void;
  readonly onMutationSettled?: (() => void) | undefined;
}

export interface TeamGovernanceActions {
  /** The owner asks the team's agents to give opinions and vote on the leader, with optional grounds. */
  readonly openRecall: (expectedLeadershipRevision: number, grounds: string | null) => Promise<void>;
  /** Runs the team's governance steps that are due now. */
  readonly advance: () => Promise<GovernanceAdvanceResult>;
  readonly resolveOwnerDecision: (decision: OwnerDecision, resolution: OwnerResolution) => Promise<void>;
}

export interface TeamGovernanceController extends Omit<GovernanceReads<OrganizationTeamGovernance, OrganizationMotion, SuccessorSelection>, 'mutate'> {
  readonly actions: TeamGovernanceActions;
}

function bindActions(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope, mutate: Mutate): TeamGovernanceActions {
  const { commands, onMutationSettled } = access;
  return {
    openRecall: async (revision, grounds) => {
      try {
        await mutate((signal) => commands.openRecall(scope, revision, grounds, signal));
      } finally {
        onMutationSettled?.();
      }
    },
    advance: async () => {
      try {
        return (await mutate((signal) => commands.advance(scope, signal))).advance;
      } finally {
        onMutationSettled?.();
      }
    },
    resolveOwnerDecision: async (decision, resolution) => {
      try {
        await mutate((signal) => commands.resolveOwnerDecision(scope, decision, resolution, signal));
      } finally {
        onMutationSettled?.();
      }
    },
  };
}

/**
 * Governance of one team. The view loads it on entering, on the screen's Refresh, after every command
 * (whether it succeeded or failed) and, while something runs, on the panel's polling tick. Every read hands
 * its leadership to the Teams, Leadership and Missions views (newer revisions only); nothing is applied
 * optimistically. A failure meaning the governance moved on sets `changed`.
 */
export function useTeamGovernance(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): TeamGovernanceController {
  const applyLeadershipRef = useRef(access.applyTeamLeadership);
  const { reader } = access;
  const { organizationId, teamId } = scope;
  useEffect(() => {
    applyLeadershipRef.current = access.applyTeamLeadership;
  });
  const source = useMemo(
    (): GovernanceSource<OrganizationTeamGovernance, OrganizationMotion, SuccessorSelection> => ({
      readState: (signal) => reader.getOrganizationTeamGovernance(organizationId, teamId, signal),
      onState: (next) => {
        applyLeadershipRef.current(teamId, next.leadership);
      },
      toShow: (next, focus) => ({
        motion: motionToShow(next, focus.motion),
        selection: selectionToShow(next.governance.openSelection, next.selections, focus.selection),
      }),
      readMotion: (id, signal) => reader.getOrganizationMotion(organizationId, teamId, id, signal),
      readSelection: (id, signal) => reader.getOrganizationSuccessorSelection(organizationId, teamId, id, signal),
      motionId: (motion) => motion.motionId,
      selectionId: (selection) => selection.selectionId,
    }),
    [reader, organizationId, teamId],
  );
  const { mutate, ...rest } = useGovernanceReads(source);
  return { ...rest, actions: bindActions(access, scope, mutate) };
}
