import type { GatewayClient } from '../../api/gatewayClient';
import type { ConsoleItemMeta, DiscussionSessionResponse } from '../../api/types';

export function persistDagLaunchMetadata(params: {
  readonly dagRunId: string;
  readonly threadId: string;
  readonly workspaceId: string;
  readonly resolvedTitle: string;
  readonly parentThreadId: string | null;
  readonly replacedRunId: string | null;
  readonly planId: string | undefined;
  readonly isFavorite: boolean;
  readonly nowMs: number;
  readonly client: GatewayClient;
  readonly consoleItemMetaByKey: Map<string, ConsoleItemMeta>;
  readonly onDiscussionUpdated: (updated: DiscussionSessionResponse) => void;
}): void {
  const {
    dagRunId,
    threadId,
    workspaceId,
    resolvedTitle,
    parentThreadId,
    replacedRunId,
    planId,
    isFavorite,
    nowMs,
    client,
    consoleItemMetaByKey,
    onDiscussionUpdated,
  } = params;
  consoleItemMetaByKey.set(`dag:${dagRunId}`, {
    itemKind: 'dag',
    itemId: dagRunId,
    workspaceId,
    customTitle: resolvedTitle,
    isFavorite,
    isDeleted: false,
    updatedAtMs: nowMs,
    parent_item_id: parentThreadId,
    execution_mode: 'dag',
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
      execution_mode: 'dag',
    });
  }
  if (typeof client.upsertConsoleItemMetadata === 'function') {
    if (shouldSyncRemote) {
      void client
        .upsertConsoleItemMetadata({
          itemKind: 'dag',
          itemId: dagRunId,
          workspaceId,
          customTitle: resolvedTitle,
          ...(isFavorite ? { isFavorite: true } : {}),
          ...(parentThreadId !== null ? { parent_item_id: parentThreadId } : {}),
          execution_mode: 'dag',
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
          execution_mode: 'dag',
        })
        .catch(() => undefined);
    }
  }
  if (parentThreadId !== null && typeof client.updateDiscussion === 'function') {
    void client
      .updateDiscussion(parentThreadId, {
        planLaunch: {
          ...(planId !== undefined ? { planId } : {}),
          runId: dagRunId,
          executionMode: 'dag',
          title: resolvedTitle,
          launchedAtMs: nowMs,
        },
      })
      .then(onDiscussionUpdated)
      .catch(() => undefined);
  }
}
