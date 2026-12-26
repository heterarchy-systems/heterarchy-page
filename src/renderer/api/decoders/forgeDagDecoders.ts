// Domain decoders (forgeDagDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectBoolean, expectEnum, expectInteger, expectLiteralFalse, expectLiteralTrue, expectNonEmptyString, expectNullable, expectRecord, expectString, requireField } from '../../../shared/decode';
import { parseActivityId, parseDagRevision, parseGoalId, parseNodeId, parseWorkspaceId } from '../../../shared/ids';
import { CANONICAL_DAG_STATUSES, DAG_LINEAGE_KINDS, DAG_NODE_LIFECYCLES, DAG_NODE_STATUSES, DASHBOARD_DAG_NODE_STATUSES, DASHBOARD_DAG_SOURCE_STATES } from './enumVocab';
import { decodeForgeEnvelope, requireCorrelation } from './envelopeHelpers';
import type { ActivityId, GoalId, WorkspaceId } from '../../../shared/ids';
import type { ForgeDagCurrentResult, ForgeDagEdge, ForgeDagLineage, ForgeDagNode, ForgeDagProgressResponse } from '../types';

export function decodeForgeDagProgressResponse(
  value: unknown,
  expected: {
    readonly workspaceId: WorkspaceId;
    readonly activityId: ActivityId;
    readonly goalId: GoalId;
  },
): ForgeDagProgressResponse {
  const path = 'orchestration.forge.dagProgress';
  const rec = expectRecord(value, path);
  const countsPath = `${path}.counts`;
  const countsRec = expectRecord(requireField(rec, 'counts', path), countsPath);
  const nodes = decodeArray(
    requireField(rec, 'nodes', path),
    `${path}.nodes`,
    (raw, nodePath) => {
      const nodeRec = expectRecord(raw, nodePath);
      return {
        nodeId: parseNodeId(requireField(nodeRec, 'nodeId', nodePath), `${nodePath}.nodeId`),
        title: expectString(requireField(nodeRec, 'title', nodePath), `${nodePath}.title`),
        nodeRevision: expectInteger(
          requireField(nodeRec, 'nodeRevision', nodePath),
          `${nodePath}.nodeRevision`,
          { min: 0 },
        ),
        status: expectEnum(
          requireField(nodeRec, 'status', nodePath),
          `${nodePath}.status`,
          DASHBOARD_DAG_NODE_STATUSES,
        ),
      };
    },
  );
  const counts = {
    pending: expectInteger(requireField(countsRec, 'pending', countsPath), `${countsPath}.pending`, {
      min: 0,
    }),
    running: expectInteger(requireField(countsRec, 'running', countsPath), `${countsPath}.running`, {
      min: 0,
    }),
    stopped: expectInteger(requireField(countsRec, 'stopped', countsPath), `${countsPath}.stopped`, {
      min: 0,
    }),
    verified: expectInteger(
      requireField(countsRec, 'verified', countsPath),
      `${countsPath}.verified`,
      { min: 0 },
    ),
    failed: expectInteger(requireField(countsRec, 'failed', countsPath), `${countsPath}.failed`, {
      min: 0,
    }),
    unknown: expectInteger(requireField(countsRec, 'unknown', countsPath), `${countsPath}.unknown`, {
      min: 0,
    }),
  };
  requireCorrelation(
    counts.pending,
    nodes.filter((node) => node.status === 'pending').length,
    `${countsPath}.pending`,
  );
  requireCorrelation(
    counts.running,
    nodes.filter((node) => node.status === 'running').length,
    `${countsPath}.running`,
  );
  requireCorrelation(
    counts.stopped,
    nodes.filter((node) => node.status === 'stopped').length,
    `${countsPath}.stopped`,
  );
  requireCorrelation(
    counts.verified,
    nodes.filter((node) => node.status === 'verified').length,
    `${countsPath}.verified`,
  );
  requireCorrelation(
    counts.failed,
    nodes.filter((node) => node.status === 'failed').length,
    `${countsPath}.failed`,
  );
  requireCorrelation(
    counts.unknown,
    nodes.filter((node) => node.status === 'unknown').length,
    `${countsPath}.unknown`,
  );
  const canonicalPath = `${path}.canonical`;
  const canonicalRec = expectRecord(requireField(rec, 'canonical', path), canonicalPath);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  const activityId = parseActivityId(
    requireField(rec, 'activityId', path),
    `${path}.activityId`,
  );
  const goalId = parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`);
  requireCorrelation(workspaceId, expected.workspaceId, `${path}.workspaceId`);
  requireCorrelation(activityId, expected.activityId, `${path}.activityId`);
  requireCorrelation(goalId, expected.goalId, `${path}.goalId`);
  return {
    workspaceId,
    activityId,
    goalId,
    goalRevision: expectNullable(
      requireField(rec, 'goalRevision', path),
      `${path}.goalRevision`,
      (raw, revisionPath) => expectInteger(raw, revisionPath, { min: 0 }),
    ),
    dagRevision: expectNullable(
      requireField(rec, 'dagRevision', path),
      `${path}.dagRevision`,
      (raw, revisionPath) => expectInteger(raw, revisionPath, { min: 0 }),
    ),
    revisionId: expectNullable(
      requireField(rec, 'revisionId', path),
      `${path}.revisionId`,
      expectNonEmptyString,
    ),
    sourceState: expectEnum(
      requireField(rec, 'sourceState', path),
      `${path}.sourceState`,
      DASHBOARD_DAG_SOURCE_STATES,
    ),
    nodes,
    counts,
    canonical: {
      status: expectEnum(
        requireField(canonicalRec, 'status', canonicalPath),
        `${canonicalPath}.status`,
        CANONICAL_DAG_STATUSES,
      ),
    },
  };
}

function decodeForgeDagNode(value: unknown, path: string): ForgeDagNode {
  const rec = expectRecord(value, path);
  return {
    node_id: parseNodeId(requireField(rec, 'node_id', path), `${path}.node_id`),
    ordinal: expectInteger(requireField(rec, 'ordinal', path), `${path}.ordinal`, { min: 0 }),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    objective: expectString(requireField(rec, 'objective', path), `${path}.objective`),
    acceptance: decodeArray(
      requireField(rec, 'acceptance', path),
      `${path}.acceptance`,
      expectString,
    ),
    lifecycle: expectEnum(
      requireField(rec, 'lifecycle', path),
      `${path}.lifecycle`,
      DAG_NODE_LIFECYCLES,
    ),
    lifecycle_reason: expectNullable(
      requireField(rec, 'lifecycle_reason', path),
      `${path}.lifecycle_reason`,
      expectString,
    ),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, DAG_NODE_STATUSES),
    waiting_on: decodeArray(requireField(rec, 'waiting_on', path), `${path}.waiting_on`, (v, p) =>
      parseNodeId(v, p),
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    evidence_count: expectInteger(
      requireField(rec, 'evidence_count', path),
      `${path}.evidence_count`,
      { min: 0 },
    ),
    created_at_ms: expectInteger(
      requireField(rec, 'created_at_ms', path),
      `${path}.created_at_ms`,
    ),
    updated_at_ms: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
    ),
  };
}

function decodeForgeDagEdge(value: unknown, path: string): ForgeDagEdge {
  const rec = expectRecord(value, path);
  return {
    upstream: parseNodeId(requireField(rec, 'upstream', path), `${path}.upstream`),
    downstream: parseNodeId(requireField(rec, 'downstream', path), `${path}.downstream`),
  };
}

function decodeForgeDagLineage(value: unknown, path: string): ForgeDagLineage {
  const rec = expectRecord(value, path);
  return {
    prior_node_id: parseNodeId(requireField(rec, 'prior_node_id', path), `${path}.prior_node_id`),
    successor_node_id: parseNodeId(
      requireField(rec, 'successor_node_id', path),
      `${path}.successor_node_id`,
    ),
    kind: expectEnum(requireField(rec, 'kind', path), `${path}.kind`, DAG_LINEAGE_KINDS),
  };
}

export function decodeForgeDagCurrentResult(value: unknown, path: string): ForgeDagCurrentResult {
  const rec = expectRecord(value, path);
  const found = expectBoolean(requireField(rec, 'found', path), `${path}.found`);
  if (!found) {
    return { found: expectLiteralFalse(found, `${path}.found`) };
  }
  return {
    found: expectLiteralTrue(found, `${path}.found`),
    goal_id: parseGoalId(requireField(rec, 'goal_id', path), `${path}.goal_id`),
    revision_id: expectNonEmptyString(
      requireField(rec, 'revision_id', path),
      `${path}.revision_id`,
    ),
    base_goal_revision: expectInteger(
      requireField(rec, 'base_goal_revision', path),
      `${path}.base_goal_revision`,
      { min: 0 },
    ),
    dag_revision: parseDagRevision(
      requireField(rec, 'dag_revision', path),
      `${path}.dag_revision`,
    ),
    parent_revision: expectNullable(
      requireField(rec, 'parent_revision', path),
      `${path}.parent_revision`,
      (v, p) => parseDagRevision(v, p),
    ),
    created_at_ms: expectInteger(
      requireField(rec, 'created_at_ms', path),
      `${path}.created_at_ms`,
    ),
    head_revision: parseDagRevision(
      requireField(rec, 'head_revision', path),
      `${path}.head_revision`,
    ),
    head_updated_at_ms: expectInteger(
      requireField(rec, 'head_updated_at_ms', path),
      `${path}.head_updated_at_ms`,
    ),
    node_count: expectInteger(requireField(rec, 'node_count', path), `${path}.node_count`, {
      min: 0,
    }),
    nodes: decodeArray(requireField(rec, 'nodes', path), `${path}.nodes`, decodeForgeDagNode),
    edges: decodeArray(requireField(rec, 'edges', path), `${path}.edges`, decodeForgeDagEdge),
    lineage: decodeArray(
      requireField(rec, 'lineage', path),
      `${path}.lineage`,
      decodeForgeDagLineage,
    ),
  };
}

export function decodeForgeDagCurrentEnvelope(value: unknown): ForgeDagCurrentResult {
  return decodeForgeEnvelope(value, 'forge.dag.current', decodeForgeDagCurrentResult);
}
