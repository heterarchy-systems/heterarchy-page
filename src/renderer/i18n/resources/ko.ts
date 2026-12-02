import { koCore } from './ko/core';
import { koDiscussionRoom } from './ko/discussionRoom';
import { koDiscussionArena } from './ko/discussionArena';
import { koDiscussionOutcome } from './ko/discussionOutcome';
import { koDiscussionSetup } from './ko/discussionSetup';
import { koOrganization } from './ko/organization';
import { koDag } from './ko/dag';
import { koSwarm } from './ko/swarm';
import { koAdmin } from './ko/admin';
import type { LocaleResource } from './en';

/** Korean UI strings (default locale). */
export const ko: LocaleResource = {
  ...koCore,
  discussionRoom: koDiscussionRoom,
  discussionArena: koDiscussionArena,
  discussionOutcome: koDiscussionOutcome,
  discussionSetup: koDiscussionSetup,
  organization: koOrganization,
  dag: koDag,
  swarm: koSwarm,
  admin: koAdmin,
};
