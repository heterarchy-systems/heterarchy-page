import type { GatewayClient } from '../../api/gatewayClient';
import type { ConsoleItemMeta, DiscussionSessionResponse } from '../../api/types';

export function persistSwarmLaunchMetadata(params: {
  readonly swarmRunId: string;
  readonly threadId: string;
  readonly workspaceId: string;
  readonly resolvedTitle: string;
  readonly parentThreadId: string | null;
  readonly replacedRunId: string | null;
  readonly planId: string | undefined;
  readonly isFavorite: boolean;
  readonly executionMode: 'dag' | 'swarm';
  readonly nowMs: number;
  readonly client: GatewayClient;
  readonly consoleItemMetaByKey: Map<string, ConsoleItemMeta>;
  readonly onDiscussionUpdated: (updated: DiscussionSessionResponse) => void;
}): void {
  const {
    swarmRunId,
    threadId,
    workspaceId,
    resolvedTitle,
    parentThreadId,
    replacedRunId,
    planId,
    isFavorite,
    executionMode,
    nowMs,
    client,
    consoleItemMetaByKey,
    onDiscussionUpdated,
  } = params;
  consoleItemMetaByKey.set(`swarm:${swarmRunId}`, {
    itemKind: 'swarm',
    itemId: swarmRunId,
    workspaceId,
    customTitle: resolvedTitle,
    isFavorite,
    isDeleted: false,
    updatedAtMs: nowMs,
    parent_item_id: parentThreadId,
    execution_mode: executionMode,
  });
  const shouldSyncRemote = parentThreadId !== null || replacedRunId !== null;
  if (shouldSyncRemote) {
    consoleItemMetaByKey.set(`thread:${threadId}`, {
      itemKind: 'thread',
      itemId: threadId,
      workspaceId,
      customTitle: resolvedTitle,
      isFavorite,
      isDeleted: false,
      updatedAtMs: nowMs,
      parent_item_id: parentThreadId,
      execution_mode: executionMode,
    });
  }
  if (typeof client.upsertConsoleItemMetadata === 'function') {
    if (shouldSyncRemote) {
      void client
        .upsertConsoleItemMetadata({
          itemKind: 'swarm',
          itemId: swarmRunId,
          workspaceId,
          customTitle: resolvedTitle,
          ...(isFavorite ? { isFavorite: true } : {}),
          ...(parentThreadId !== null ? { parent_item_id: parentThreadId } : {}),
          execution_mode: executionMode,
        })
        .catch(() => undefined);
    }
    if (parentThreadId !== null) {
      void client
        .upsertConsoleItemMetadata({
          itemKind: 'thread',
          itemId: threadId,
          workspaceId,
          customTitle: resolvedTitle,
          ...(isFavorite ? { isFavorite: true } : {}),
          parent_item_id: parentThreadId,
          execution_mode: executionMode,
        })
        .catch(() => undefined);
    }
  }
  if (parentThreadId !== null && typeof client.updateDiscussion === 'function') {
    void client
      .updateDiscussion(parentThreadId, {
        planLaunch: {
          ...(planId !== undefined ? { planId } : {}),
          runId: swarmRunId,
          executionMode,
          title: resolvedTitle,
          launchedAtMs: nowMs,
        },
      })
      .then(onDiscussionUpdated)
      .catch(() => undefined);
  }
}
