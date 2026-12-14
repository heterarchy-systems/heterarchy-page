import { koCore } from './ko/core';
import { koMcpAndSettings } from './ko/mcpAndSettings';
import { koDiscussionRoom } from './ko/discussionRoom';
import { koDiscussionArena } from './ko/discussionArena';
import { koDiscussionOutcome } from './ko/discussionOutcome';
import { koDiscussionSetup } from './ko/discussionSetup';
import { koOrganization } from './ko/organization';
import { koOrganizationMission } from './ko/organizationMission';
import { koOrganizationGovernance } from './ko/organizationGovernance';
import { koOrchestratorGovernance } from './ko/orchestratorGovernance';
import { koDag } from './ko/dag';
import { koAdmin } from './ko/admin';
import { koSituationBoard } from './ko/situationBoard';
import type { LocaleResource } from './en';

/** Korean UI strings (default locale). */
export const ko: LocaleResource = {
  ...koCore,
  ...koMcpAndSettings,
  discussionRoom: koDiscussionRoom,
  discussionArena: koDiscussionArena,
  discussionOutcome: koDiscussionOutcome,
  discussionSetup: koDiscussionSetup,
  organization: koOrganization,
  organizationMission: koOrganizationMission,
  organizationGovernance: koOrganizationGovernance,
  orchestratorGovernance: koOrchestratorGovernance,
  dag: koDag,
  admin: koAdmin,
  situationBoard: koSituationBoard,
};
