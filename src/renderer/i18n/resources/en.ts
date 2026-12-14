import { enCore } from './en/core';
import { enMcpAndSettings } from './en/mcpAndSettings';
import { enDiscussionRoom } from './en/discussionRoom';
import { enDiscussionArena } from './en/discussionArena';
import { enDiscussionOutcome } from './en/discussionOutcome';
import { enDiscussionSetup } from './en/discussionSetup';
import { enOrganization } from './en/organization';
import { enOrganizationMission } from './en/organizationMission';
import { enOrganizationGovernance } from './en/organizationGovernance';
import { enOrchestratorGovernance } from './en/orchestratorGovernance';
import { enDag } from './en/dag';
import { enAdmin } from './en/admin';
import { enSituationBoard } from './en/situationBoard';
import type { LocaleShape } from './types';

/**
 * English UI strings, the key-shape source of truth. Each area owns one namespace file under
 * ./en and its mirror under ./ko. Placeholders use i18next `{{name}}` syntax.
 */
export const en = {
  ...enCore,
  ...enMcpAndSettings,
  discussionRoom: enDiscussionRoom,
  discussionArena: enDiscussionArena,
  discussionOutcome: enDiscussionOutcome,
  discussionSetup: enDiscussionSetup,
  organization: enOrganization,
  organizationMission: enOrganizationMission,
  organizationGovernance: enOrganizationGovernance,
  orchestratorGovernance: enOrchestratorGovernance,
  dag: enDag,
  admin: enAdmin,
  situationBoard: enSituationBoard,
};

/** Shape every locale must satisfy. */
export type LocaleResource = LocaleShape<typeof en>;
