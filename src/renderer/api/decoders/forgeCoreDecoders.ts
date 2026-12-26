import { decodeStringList, enumOf, expectNonEmptyString, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, requireField, WireDecodeError } from '../../../shared/decode';
import { parseActivityId, parseGoalId, parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import { FORGE_ACTIVITY_LIVENESSES, FORGE_ACTIVITY_STATES, FORGE_GOAL_STATUS_KINDS, FORGE_GOAL_VERIFICATION_KINDS, LOCATION_STATES } from './enumVocab';
import { decodeForgeEnvelope, requireCorrelation } from './envelopeHelpers';
import type { WorkspaceId } from '../../../shared/ids';
import type { ForgeActivityListResult, ForgeActivityProjection, ForgeGoal, ForgeGoalListResponse, ForgeLocationEntry, ForgeWorkspaceEntry } from '../types';

export function decodeForgeLocationList(value: unknown): readonly ForgeLocationEntry[] {
  return decodeForgeEnvelope(value, 'forge.locations', (res, path) => {
    const rec = expectRecord(res, path);
    return field(rec, 'entries', path, listOf((item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        location_id: field(entry, 'location_id', itemPath, parseLocationId),
        display_name: field(entry, 'display_name', itemPath, expectString),
        revision: field(entry, 'revision', itemPath, parseLocationRevision),
        state: field(entry, 'state', itemPath, enumOf(LOCATION_STATES)),
      };
    }));
  });
}

export function decodeForgeWorkspaceList(value: unknown): readonly ForgeWorkspaceEntry[] {
  return decodeForgeEnvelope(value, 'forge.workspaces', (res, path) => {
    const rec = expectRecord(res, path);
    return field(rec, 'entries', path, listOf((item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        locator: field(entry, 'locator', itemPath, expectString),
        display_name: field(entry, 'display_name', itemPath, expectString),
        workspace_id: field(entry, 'workspace_id', itemPath, parseWorkspaceId),
        workspace_revision: field(entry, 'workspace_revision', itemPath, parseWorkspaceRevision),
      };
    }));
  });
}

function decodeForgeActivityProjection(value: unknown, path: string): ForgeActivityProjection {
  const rec = expectRecord(value, path);
  return {
    activity_id: field(rec, 'activity_id', path, parseActivityId),
    workspace_id: field(rec, 'workspace_id', path, parseWorkspaceId),
    state: field(rec, 'state', path, enumOf(FORGE_ACTIVITY_STATES)),
    liveness: field(rec, 'liveness', path, enumOf(FORGE_ACTIVITY_LIVENESSES)),
    revision: field(rec, 'revision', path, nonNegativeInt),
    created_at_ms: field(rec, 'created_at_ms', path, nonNegativeInt),
    updated_at_ms: field(rec, 'updated_at_ms', path, nonNegativeInt),
    lease_owner_id: nullableField(rec, 'lease_owner_id', path, expectNonEmptyString),
    lease_until_ms: nullableField(rec, 'lease_until_ms', path, nonNegativeInt),
    lease_revision: field(rec, 'lease_revision', path, nonNegativeInt),
  };
}

export function decodeForgeActivityListEnvelope(
  value: unknown,
  expected?: {
    readonly locator: string;
    readonly workspace_id: WorkspaceId;
    readonly workspace_revision: number;
  },
): ForgeActivityListResult {
  return decodeForgeEnvelope(value, 'forge.activities.list', (res, path) => {
    const rec = expectRecord(res, path);
    const scopeRec = field(rec, 'scope', path, expectRecord);
    const scope = {
      workspace_id: field(scopeRec, 'workspace_id', `${path}.scope`, parseWorkspaceId),
      workspace_revision: field(scopeRec, 'workspace_revision', `${path}.scope`, parseWorkspaceRevision),
      locator: field(scopeRec, 'locator', `${path}.scope`, expectString),
    };
    const activities = field(rec, 'activities', path, listOf(decodeForgeActivityProjection));
    if (expected !== undefined) {
      requireCorrelation(scope.workspace_id, expected.workspace_id, `${path}.scope.workspace_id`);
      requireCorrelation(
        scope.workspace_revision,
        expected.workspace_revision,
        `${path}.scope.workspace_revision`,
      );
      requireCorrelation(scope.locator, expected.locator, `${path}.scope.locator`);
    }
    for (let idx = 0; idx < activities.length; idx += 1) {
      const activity = activities[idx];
      if (activity !== undefined) {
        requireCorrelation(
          activity.workspace_id,
          scope.workspace_id,
          `${path}.activities[${String(idx)}].workspace_id`,
        );
      }
    }
    return { scope, activities };
  });
}

function decodeForgeGoal(value: unknown, path: string): ForgeGoal {
  const rec = expectRecord(value, path);
  const statusPath = `${path}.status`;
  const statusRec = expectRecord(requireField(rec, 'status', path), statusPath);
  const verificationRequirements = field(rec, 'verificationRequirements', path, listOf((raw, itemPath) => {
      const verificationRec = expectRecord(raw, itemPath);
      return {
        kind: field(verificationRec, 'kind', itemPath, enumOf(FORGE_GOAL_VERIFICATION_KINDS)),
        description: field(verificationRec, 'description', itemPath, expectString),
      };
    }));
  return {
    goalId: field(rec, 'goalId', path, parseGoalId),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    revision: field(rec, 'revision', path, nonNegativeInt),
    status: {
      kind: field(statusRec, 'kind', statusPath, enumOf(FORGE_GOAL_STATUS_KINDS)),
      reason: nullableField(statusRec, 'reason', statusPath, expectString),
    },
    objective: field(rec, 'objective', path, expectString),
    successCriteria: field(rec, 'successCriteria', path, decodeStringList),
    constraints: field(rec, 'constraints', path, decodeStringList),
    outOfScope: field(rec, 'outOfScope', path, decodeStringList),
    verificationRequirements,
    stopConditions: field(rec, 'stopConditions', path, decodeStringList),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

export function decodeForgeGoalListResponse(
  value: unknown,
  expectedWorkspaceId: WorkspaceId,
): ForgeGoalListResponse {
  const path = 'orchestration.forge.goalList';
  const rec = expectRecord(value, path);
  const goals = field(rec, 'goals', path, listOf(decodeForgeGoal));
  if (goals.length > 100) {
    throw new WireDecodeError(`${path}.goals`, 'exceeds the source result bound');
  }
  const seenGoalIds = new Set<string>();
  goals.forEach((goal, index) => {
    const goalPath = `${path}.goals[${String(index)}]`;
    requireCorrelation(goal.workspaceId, expectedWorkspaceId, `${goalPath}.workspaceId`);
    if (seenGoalIds.has(goal.goalId)) {
      throw new WireDecodeError(`${goalPath}.goalId`, 'duplicates a Goal identity');
    }
    seenGoalIds.add(goal.goalId);
  });
  return { goals };
}
