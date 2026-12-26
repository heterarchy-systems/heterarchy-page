import type { NativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationTypes';
import { buildOrganizationLiveProjection } from '../../src/renderer/components/center/organization/organizationCollaborationModel';
import type { OrganizationTeamsTabProps } from '../../src/renderer/components/center/OrganizationTeamsTab';
import { type AgentProfileView } from '../../src/renderer/components/types/uiModels';

/** Teams-tab projection props for an organization with no runs. */
export function idleTeamsProjection(
  ledger: NativeOrganizationLedger,
  profiles: OrganizationTeamsTabProps['profiles'],
): Pick<OrganizationTeamsTabProps, 'teamsActivityById' | 'collaborationGraph'> {
  const { teamsById, collaborationGraph } = buildOrganizationLiveProjection({
    ledger,
    profiles,
    inspectedRuns: [],
  });
  return { teamsActivityById: teamsById, collaborationGraph };
}

export function activeProfileView(profileId: string, displayName: string): AgentProfileView {
  return {
    profileId,
    stableName: displayName.toLowerCase(),
    displayName,
    providerFamily: 'claude',
    preferredModel: null,
    preferredReasoning: null,
    lifecycleState: 'active',
    baseCapabilities: [],
    revision: 1,
  };
}
