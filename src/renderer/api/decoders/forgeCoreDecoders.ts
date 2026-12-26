// Domain decoders (forgeCoreDecoders) — split from src/renderer/api/decoders.ts.

import { WireDecodeError, decodeArray, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectRecord, expectString, requireField } from '../../../shared/decode';
import { parseActivityId, parseGoalId, parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import { FORGE_ACTIVITY_LIVENESSES, FORGE_ACTIVITY_STATES, FORGE_GOAL_STATUS_KINDS, FORGE_GOAL_VERIFICATION_KINDS, LOCATION_STATES } from './enumVocab';
import { decodeForgeEnvelope, requireCorrelation } from './envelopeHelpers';
import type { WorkspaceId } from '../../../shared/ids';
import type { ForgeActivityListResult, ForgeActivityProjection, ForgeGoal, ForgeGoalListResponse, ForgeLocationEntry, ForgeWorkspaceEntry } from '../types';

export function decodeForgeLocationList(value: unknown): readonly ForgeLocationEntry[] {
  return decodeForgeEnvelope(value, 'forge.locations', (res, path) => {
    const rec = expectRecord(res, path);
    return decodeArray(requireField(rec, 'entries', path), `${path}.entries`, (item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        location_id: parseLocationId(
          requireField(entry, 'location_id', itemPath),
          `${itemPath}.location_id`,
        ),
        display_name: expectString(
          requireField(entry, 'display_name', itemPath),
          `${itemPath}.display_name`,
        ),
        revision: parseLocationRevision(
          requireField(entry, 'revision', itemPath),
          `${itemPath}.revision`,
        ),
        state: expectEnum(
          requireField(entry, 'state', itemPath),
          `${itemPath}.state`,
          LOCATION_STATES,
        ),
      };
    });
  });
}

export function decodeForgeWorkspaceList(value: unknown): readonly ForgeWorkspaceEntry[] {
  return decodeForgeEnvelope(value, 'forge.workspaces', (res, path) => {
    const rec = expectRecord(res, path);
    return decodeArray(requireField(rec, 'entries', path), `${path}.entries`, (item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        locator: expectString(requireField(entry, 'locator', itemPath), `${itemPath}.locator`),
        display_name: expectString(
          requireField(entry, 'display_name', itemPath),
          `${itemPath}.display_name`,
        ),
        workspace_id: parseWorkspaceId(
          requireField(entry, 'workspace_id', itemPath),
          `${itemPath}.workspace_id`,
        ),
        workspace_revision: parseWorkspaceRevision(
          requireField(entry, 'workspace_revision', itemPath),
          `${itemPath}.workspace_revision`,
        ),
      };
    });
  });
}

function decodeForgeActivityProjection(value: unknown, path: string): ForgeActivityProjection {
  const rec = expectRecord(value, path);
  return {
    activity_id: parseActivityId(requireField(rec, 'activity_id', path), `${path}.activity_id`),
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    state: expectEnum(requireField(rec, 'state', path), `${path}.state`, FORGE_ACTIVITY_STATES),
    liveness: expectEnum(
      requireField(rec, 'liveness', path),
      `${path}.liveness`,
      FORGE_ACTIVITY_LIVENESSES,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    created_at_ms: expectInteger(
      requireField(rec, 'created_at_ms', path),
      `${path}.created_at_ms`,
      { min: 0 },
    ),
    updated_at_ms: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
      { min: 0 },
    ),
    lease_owner_id: expectNullable(
      requireField(rec, 'lease_owner_id', path),
      `${path}.lease_owner_id`,
      expectNonEmptyString,
    ),
    lease_until_ms: expectNullable(
      requireField(rec, 'lease_until_ms', path),
      `${path}.lease_until_ms`,
      (raw, p) => expectInteger(raw, p, { min: 0 }),
    ),
    lease_revision: expectInteger(
      requireField(rec, 'lease_revision', path),
      `${path}.lease_revision`,
      { min: 0 },
    ),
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
    const scopeRec = expectRecord(requireField(rec, 'scope', path), `${path}.scope`);
    const scope = {
      workspace_id: parseWorkspaceId(
        requireField(scopeRec, 'workspace_id', `${path}.scope`),
        `${path}.scope.workspace_id`,
      ),
      workspace_revision: parseWorkspaceRevision(
        requireField(scopeRec, 'workspace_revision', `${path}.scope`),
        `${path}.scope.workspace_revision`,
      ),
      locator: expectString(
        requireField(scopeRec, 'locator', `${path}.scope`),
        `${path}.scope.locator`,
      ),
    };
    const activities = decodeArray(
      requireField(rec, 'activities', path),
      `${path}.activities`,
      decodeForgeActivityProjection,
    );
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
  const verificationRequirements = decodeArray(
    requireField(rec, 'verificationRequirements', path),
    `${path}.verificationRequirements`,
    (raw, itemPath) => {
      const verificationRec = expectRecord(raw, itemPath);
      return {
        kind: expectEnum(
          requireField(verificationRec, 'kind', itemPath),
          `${itemPath}.kind`,
          FORGE_GOAL_VERIFICATION_KINDS,
        ),
        description: expectString(
          requireField(verificationRec, 'description', itemPath),
          `${itemPath}.description`,
        ),
      };
    },
  );
  return {
    goalId: parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    status: {
      kind: expectEnum(
        requireField(statusRec, 'kind', statusPath),
        `${statusPath}.kind`,
        FORGE_GOAL_STATUS_KINDS,
      ),
      reason: expectNullable(
        requireField(statusRec, 'reason', statusPath),
        `${statusPath}.reason`,
        expectString,
      ),
    },
    objective: expectString(requireField(rec, 'objective', path), `${path}.objective`),
    successCriteria: decodeArray(
      requireField(rec, 'successCriteria', path),
      `${path}.successCriteria`,
      expectString,
    ),
    constraints: decodeArray(
      requireField(rec, 'constraints', path),
      `${path}.constraints`,
      expectString,
    ),
    outOfScope: decodeArray(
      requireField(rec, 'outOfScope', path),
      `${path}.outOfScope`,
      expectString,
    ),
    verificationRequirements,
    stopConditions: decodeArray(
      requireField(rec, 'stopConditions', path),
      `${path}.stopConditions`,
      expectString,
    ),
    createdAtMs: expectInteger(
      requireField(rec, 'createdAtMs', path),
      `${path}.createdAtMs`,
      { min: 0 },
    ),
    updatedAtMs: expectInteger(
      requireField(rec, 'updatedAtMs', path),
      `${path}.updatedAtMs`,
      { min: 0 },
    ),
  };
}

export function decodeForgeGoalListResponse(
  value: unknown,
  expectedWorkspaceId: WorkspaceId,
): ForgeGoalListResponse {
  const path = 'orchestration.forge.goalList';
  const rec = expectRecord(value, path);
  const goals = decodeArray(requireField(rec, 'goals', path), `${path}.goals`, decodeForgeGoal);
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
