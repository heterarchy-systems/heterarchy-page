import { useCallback, useState } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import type {
  ModeratorSystemPromptItem,
  UpsertModeratorSystemPromptRequest,
} from '../api/types';

export function useModeratorSystemPrompts(client: GatewayClient): {
  readonly prompts: readonly ModeratorSystemPromptItem[];
  readonly refresh: (activeClient?: GatewayClient, signal?: AbortSignal) => Promise<void>;
  readonly upsert: (request: UpsertModeratorSystemPromptRequest) => Promise<void>;
  readonly remove: (promptId: string) => Promise<void>;
} {
  const [prompts, setPrompts] = useState<readonly ModeratorSystemPromptItem[]>([]);

  const refresh = useCallback(
    async (activeClient: GatewayClient = client, signal?: AbortSignal): Promise<void> => {
      if (typeof activeClient.listModeratorSystemPrompts !== 'function') {
        return;
      }
      try {
        const res = await activeClient.listModeratorSystemPrompts(signal);
        if (signal?.aborted === true) {
          return;
        }
        setPrompts(res.prompts);
      } catch {
        // Keep current list on transient fetch failure.
      }
    },
    [client],
  );

  const upsert = useCallback(
    async (request: UpsertModeratorSystemPromptRequest): Promise<void> => {
      if (typeof client.upsertModeratorSystemPrompt !== 'function') {
        throw new Error('Gateway 클라이언트가 중재자 시스템 프롬프트 저장을 지원하지 않습니다.');
      }
      await client.upsertModeratorSystemPrompt(request);
      await refresh(client);
    },
    [client, refresh],
  );

  const remove = useCallback(
    async (promptId: string): Promise<void> => {
      if (typeof client.deleteModeratorSystemPrompt !== 'function') {
        throw new Error('Gateway 클라이언트가 중재자 시스템 프롬프트 삭제를 지원하지 않습니다.');
      }
      await client.deleteModeratorSystemPrompt(promptId);
      await refresh(client);
    },
    [client, refresh],
  );

  return { prompts, refresh, upsert, remove };
}
