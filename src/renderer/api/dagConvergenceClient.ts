import type { DagRunId, WorkspaceId } from '../../shared/ids';
import { WireDecodeError } from '../../shared/decode';
import {
  decodeConsoleDagRunConvergenceResponse,
  decodeEdgeDispatchedPromptReceipt,
} from './dagConvergenceDecoders';
import type {
  ConsoleDagRunConvergenceResponse,
  EdgeDispatchedPromptReceipt,
} from './dagConvergenceTypes';
import { type GatewayRequestJsonFn } from './clients/clientContext';

export async function fetchDagRunConvergence(
  requestJson: GatewayRequestJsonFn,
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  signal?: AbortSignal,
): Promise<ConsoleDagRunConvergenceResponse> {
  const raw = await requestJson(
    'GET',
    `/diagnostics/console/workspaces/${workspaceId}/dag-runs/${dagRunId}/convergence`,
    undefined,
    signal,
  );
  const decoded = decodeConsoleDagRunConvergenceResponse(raw);
  if (decoded.workspaceId !== workspaceId || decoded.dagRunId !== dagRunId) {
    throw new WireDecodeError(
      'dagRun.convergence',
      'response scope does not match requested workspaceId/dagRunId',
    );
  }
  return decoded;
}

export async function fetchEdgeDispatchedPromptReceipt(
  requestJson: GatewayRequestJsonFn,
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  eventSeq: number,
  signal?: AbortSignal,
): Promise<EdgeDispatchedPromptReceipt> {
  const raw = await requestJson(
    'GET',
    `/diagnostics/console/workspaces/${workspaceId}/dag-runs/${dagRunId}/events/${String(eventSeq)}/prompt-receipt`,
    undefined,
    signal,
  );
  const decoded = decodeEdgeDispatchedPromptReceipt(raw);
  if (decoded.eventSeq !== eventSeq) {
    throw new WireDecodeError(
      'dagRun.edgePromptReceipt.eventSeq',
      `expected #${String(eventSeq)}, got #${String(decoded.eventSeq)}`,
    );
  }
  return decoded;
}
