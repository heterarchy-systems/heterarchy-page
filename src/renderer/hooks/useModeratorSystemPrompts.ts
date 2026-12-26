import { useCallback, useRef, useState } from 'react';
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

  const latestReadRef = useRef(0);

  const refresh = useCallback(
    async (activeClient: GatewayClient = client, signal?: AbortSignal): Promise<void> => {
      const readId = ++latestReadRef.current;
      try {
        const res = await activeClient.listModeratorSystemPrompts(signal);
        // A read that began before an edit must not bring the old list back.
        if (signal?.aborted === true || readId !== latestReadRef.current) return;
        setPrompts(res.prompts);
      } catch {
        // Keep current list on transient fetch failure.
      }
    },
    [client],
  );

  const upsert = useCallback(
    async (request: UpsertModeratorSystemPromptRequest): Promise<void> => {
      await client.upsertModeratorSystemPrompt(request);
      await refresh(client);
    },
    [client, refresh],
  );

  const remove = useCallback(
    async (promptId: string): Promise<void> => {
      await client.deleteModeratorSystemPrompt(promptId);
      await refresh(client);
    },
    [client, refresh],
  );

  return { prompts, refresh, upsert, remove };
}
