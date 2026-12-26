import { decodeStringList, enumOf, expectBoolean, expectInteger, expectLiteralFalse, expectLiteralTrue, expectNonEmptyString, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, requireField } from '../../../shared/decode';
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
  const nodes = field(rec, 'nodes', path, listOf((raw, nodePath) => {
      const nodeRec = expectRecord(raw, nodePath);
      return {
        nodeId: field(nodeRec, 'nodeId', nodePath, parseNodeId),
        title: field(nodeRec, 'title', nodePath, expectString),
        nodeRevision: field(nodeRec, 'nodeRevision', nodePath, nonNegativeInt),
        status: field(nodeRec, 'status', nodePath, enumOf(DASHBOARD_DAG_NODE_STATUSES)),
      };
    }));
  const counts = {
    pending: field(countsRec, 'pending', countsPath, nonNegativeInt),
    running: field(countsRec, 'running', countsPath, nonNegativeInt),
    stopped: field(countsRec, 'stopped', countsPath, nonNegativeInt),
    verified: field(countsRec, 'verified', countsPath, nonNegativeInt),
    failed: field(countsRec, 'failed', countsPath, nonNegativeInt),
    unknown: field(countsRec, 'unknown', countsPath, nonNegativeInt),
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
  const workspaceId = field(rec, 'workspaceId', path, parseWorkspaceId);
  const activityId = field(rec, 'activityId', path, parseActivityId);
  const goalId = field(rec, 'goalId', path, parseGoalId);
  requireCorrelation(workspaceId, expected.workspaceId, `${path}.workspaceId`);
  requireCorrelation(activityId, expected.activityId, `${path}.activityId`);
  requireCorrelation(goalId, expected.goalId, `${path}.goalId`);
  return {
    workspaceId,
    activityId,
    goalId,
    goalRevision: nullableField(rec, 'goalRevision', path, nonNegativeInt),
    dagRevision: nullableField(rec, 'dagRevision', path, nonNegativeInt),
    revisionId: nullableField(rec, 'revisionId', path, expectNonEmptyString),
    sourceState: field(rec, 'sourceState', path, enumOf(DASHBOARD_DAG_SOURCE_STATES)),
    nodes,
    counts,
    canonical: {
      status: field(canonicalRec, 'status', canonicalPath, enumOf(CANONICAL_DAG_STATUSES)),
    },
  };
}

function decodeForgeDagNode(value: unknown, path: string): ForgeDagNode {
  const rec = expectRecord(value, path);
  return {
    node_id: field(rec, 'node_id', path, parseNodeId),
    ordinal: field(rec, 'ordinal', path, nonNegativeInt),
    title: field(rec, 'title', path, expectString),
    objective: field(rec, 'objective', path, expectString),
    acceptance: field(rec, 'acceptance', path, decodeStringList),
    lifecycle: field(rec, 'lifecycle', path, enumOf(DAG_NODE_LIFECYCLES)),
    lifecycle_reason: nullableField(rec, 'lifecycle_reason', path, expectString),
    status: field(rec, 'status', path, enumOf(DAG_NODE_STATUSES)),
    waiting_on: field(rec, 'waiting_on', path, listOf(parseNodeId)),
    revision: field(rec, 'revision', path, nonNegativeInt),
    evidence_count: field(rec, 'evidence_count', path, nonNegativeInt),
    created_at_ms: field(rec, 'created_at_ms', path, expectInteger),
    updated_at_ms: field(rec, 'updated_at_ms', path, expectInteger),
  };
}

function decodeForgeDagEdge(value: unknown, path: string): ForgeDagEdge {
  const rec = expectRecord(value, path);
  return {
    upstream: field(rec, 'upstream', path, parseNodeId),
    downstream: field(rec, 'downstream', path, parseNodeId),
  };
}

function decodeForgeDagLineage(value: unknown, path: string): ForgeDagLineage {
  const rec = expectRecord(value, path);
  return {
    prior_node_id: field(rec, 'prior_node_id', path, parseNodeId),
    successor_node_id: field(rec, 'successor_node_id', path, parseNodeId),
    kind: field(rec, 'kind', path, enumOf(DAG_LINEAGE_KINDS)),
  };
}

export function decodeForgeDagCurrentResult(value: unknown, path: string): ForgeDagCurrentResult {
  const rec = expectRecord(value, path);
  const found = field(rec, 'found', path, expectBoolean);
  if (!found) {
    return { found: expectLiteralFalse(found, `${path}.found`) };
  }
  return {
    found: expectLiteralTrue(found, `${path}.found`),
    goal_id: field(rec, 'goal_id', path, parseGoalId),
    revision_id: field(rec, 'revision_id', path, expectNonEmptyString),
    base_goal_revision: field(rec, 'base_goal_revision', path, nonNegativeInt),
    dag_revision: field(rec, 'dag_revision', path, parseDagRevision),
    parent_revision: nullableField(rec, 'parent_revision', path, parseDagRevision),
    created_at_ms: field(rec, 'created_at_ms', path, expectInteger),
    head_revision: field(rec, 'head_revision', path, parseDagRevision),
    head_updated_at_ms: field(rec, 'head_updated_at_ms', path, expectInteger),
    node_count: field(rec, 'node_count', path, nonNegativeInt),
    nodes: field(rec, 'nodes', path, listOf(decodeForgeDagNode)),
    edges: field(rec, 'edges', path, listOf(decodeForgeDagEdge)),
    lineage: field(rec, 'lineage', path, listOf(decodeForgeDagLineage)),
  };
}

export function decodeForgeDagCurrentEnvelope(value: unknown): ForgeDagCurrentResult {
  return decodeForgeEnvelope(value, 'forge.dag.current', decodeForgeDagCurrentResult);
}
