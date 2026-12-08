import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import type {
  ConsoleItemMeta,
  DiscussionPersonaItem,
  UpsertDiscussionPersonaRequest,
} from '../api/types';
import { isAborted } from '../app/appContracts';
import {
  discussionResponseToSnapshot,
  discussionSummaryToSnapshot,
} from '../app/discussionSnapshotMappers';
import type {
  DiscussionRoomHandle,
  DiscussionSessionSnapshot,
} from '../components/center/DiscussionRoom';
import { createDiscussionRoomClient } from '../components/center/runDiscussion';
import type { SettingsSectionId } from '../components/center/SettingsView';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import {
  reconcileDiscussionListPreservingOrder,
  upsertDiscussionSessionPreservingOrder,
} from '../components/sidebar/discussionListOrder';
import type { DiscussionRightTabId } from '../components/workspace/discussionPaneHelpers';
import { useModeratorSystemPrompts } from './useModeratorSystemPrompts';

function useDiscussionPersonasAndPrompts(params: {
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly setDagStudioOpen: Dispatch<SetStateAction<boolean>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
}) {
  const { client, gatewayHealth, skipInitialFetch } = params;
  const [discussionPersonas, setDiscussionPersonas] = useState<readonly DiscussionPersonaItem[]>([]);
  const moderatorPrompts = useModeratorSystemPrompts(client);
  const [settingsInitialSection, setSettingsInitialSection] =
    useState<SettingsSectionId>('connection');
  const [settingsSectionNonce, setSettingsSectionNonce] = useState<number>(0);

  const refreshDiscussionPersonas = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    void moderatorPrompts.refresh(activeClient, signal);
    if (typeof activeClient.listDiscussionPersonas !== 'function') return;
    try {
      const response = await activeClient.listDiscussionPersonas(signal);
      if (!isAborted(signal)) setDiscussionPersonas(response.personas);
    } catch {
      // Persona list remains unchanged when Orchestration is temporarily unavailable.
    }
  };

  const handleUpsertDiscussionPersona = async (
    request: UpsertDiscussionPersonaRequest,
  ): Promise<void> => {
    if (typeof client.upsertDiscussionPersona !== 'function') return;
    await client.upsertDiscussionPersona(request);
    await refreshDiscussionPersonas();
  };

  const handleDeleteDiscussionPersona = async (personaId: string): Promise<void> => {
    if (typeof client.deleteDiscussionPersona !== 'function') return;
    await client.deleteDiscussionPersona(personaId);
    setDiscussionPersonas((prev) => prev.filter((item) => item.personaId !== personaId));
    await refreshDiscussionPersonas();
  };

  const handleOpenPersonaSettings = (): void => {
    setSettingsInitialSection('personas');
    setSettingsSectionNonce((prev) => prev + 1);
    params.setDagStudioOpen(false);
    params.setWorkspacePaneOpen(false);
    params.setCenterView('settings');
    if (skipInitialFetch !== true && gatewayHealth === 'online') {
      void refreshDiscussionPersonas();
    }
  };

  return {
    discussionPersonas,
    moderatorPrompts,
    settingsInitialSection,
    settingsSectionNonce,
    refreshDiscussionPersonas,
    handleUpsertDiscussionPersona,
    handleDeleteDiscussionPersona,
    handleOpenPersonaSettings,
  };
}

export interface UseDiscussionControllerParams {
  readonly client: GatewayClient;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly dismissedThreadIdsRef: RefObject<Set<string>>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly setActiveThreadId: Dispatch<SetStateAction<string | null>>;
  readonly setExpandedWorkspaceIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setDagStudioOpen: Dispatch<SetStateAction<boolean>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
}

export function useDiscussionController(params: UseDiscussionControllerParams) {
  const { client, centerView, gatewayHealth } = params;
  const discussionRoomClient = useMemo(
    () => (gatewayHealth === 'online' ? createDiscussionRoomClient(client) : undefined),
    [gatewayHealth, client],
  );
  const selectedDiscussionIdRef = useRef<string | null>(null);
  const [discussionSessionNonce, setDiscussionSessionNonce] = useState<number>(0);
  const [discussionSessions, setDiscussionSessions] = useState<
    readonly DiscussionSessionSnapshot[]
  >([]);
  const discussionSessionsRef = useRef<readonly DiscussionSessionSnapshot[]>([]);
  useEffect(() => {
    discussionSessionsRef.current = discussionSessions;
  }, [discussionSessions]);

  const discussionRoomRef = useRef<DiscussionRoomHandle | null>(null);
  const seenDiscussionIdsRef = useRef<Set<string>>(new Set());
  const renamedDiscussionIdsRef = useRef<Set<string>>(new Set());
  const [discussionPaneTabRequest, setDiscussionPaneTabRequest] = useState<{
    readonly tab: DiscussionRightTabId;
    readonly nonce: number;
  } | null>(null);
  const [discussionCompactionBusy, setDiscussionCompactionBusy] = useState(false);
  const [focusDiscussionTurn, setFocusDiscussionTurn] = useState<{
    readonly sessionId: string;
    readonly turnSeq: number;
    readonly nonce: number;
  } | null>(null);

  const personasCtrl = useDiscussionPersonasAndPrompts({
    client,
    gatewayHealth,
    skipInitialFetch: params.skipInitialFetch,
    setDagStudioOpen: params.setDagStudioOpen,
    setWorkspacePaneOpen: params.setWorkspacePaneOpen,
    setCenterView: params.setCenterView,
  });

  const refreshDiscussionSessions = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    if (typeof activeClient.listDiscussions !== 'function') return;
    try {
      const response = await activeClient.listDiscussions(null, signal);
      if (isAborted(signal)) return;
      for (const item of response.sessions) {
        seenDiscussionIdsRef.current.add(item.sessionId);
      }
      setDiscussionSessions((prev) =>
        reconcileDiscussionListPreservingOrder({
          prev,
          summaries: response.sessions,
          summaryToSnapshot: discussionSummaryToSnapshot,
          dismissedThreadIds: params.dismissedThreadIdsRef.current,
          metaByKey: params.consoleItemMetaByKeyRef.current,
          renamedDiscussionIds: renamedDiscussionIdsRef.current,
        }),
      );
    } catch {
      // Discussion list stays as-is if Orchestration is temporarily offline.
    }
  };

  const handleDiscussionSessionChange = (snapshot: DiscussionSessionSnapshot): void => {
    const canonicalSessionId = snapshot.sessionId.trim();
    if (
      canonicalSessionId.length === 0 ||
      params.dismissedThreadIdsRef.current.has(canonicalSessionId)
    ) {
      return;
    }
    const isNewSession = !seenDiscussionIdsRef.current.has(canonicalSessionId);
    seenDiscussionIdsRef.current.add(canonicalSessionId);
    setDiscussionSessions((prev) =>
      upsertDiscussionSessionPreservingOrder({
        prev,
        snapshot,
        renamedDiscussionIds: renamedDiscussionIdsRef.current,
      }),
    );
    if (centerView === 'discussion') {
      selectedDiscussionIdRef.current = canonicalSessionId;
      params.setActiveThreadId(canonicalSessionId);
    }
    if (isNewSession && snapshot.workspaceId !== null && snapshot.workspaceId.length > 0) {
      const targetWorkspaceId = snapshot.workspaceId;
      params.setExpandedWorkspaceIds((prev) =>
        prev.includes(targetWorkspaceId) ? prev : [...prev, targetWorkspaceId],
      );
    }
  };

  const handleCreateDiscussionCompaction = async (
    sessionId: string,
    focusNote?: string | null,
  ): Promise<void> => {
    if (discussionRoomClient?.createCompaction === undefined || discussionCompactionBusy) return;
    setDiscussionCompactionBusy(true);
    try {
      const updated = await discussionRoomClient.createCompaction(sessionId, focusNote);
      const snapshot = discussionResponseToSnapshot(updated);
      handleDiscussionSessionChange(snapshot);
      discussionRoomRef.current?.updateCompactions?.(
        snapshot.sessionId,
        snapshot.compactions ?? [],
      );
    } finally {
      setDiscussionCompactionBusy(false);
    }
  };

  const clearSelectedDiscussionId = useCallback((): void => {
    selectedDiscussionIdRef.current = null;
  }, []);

  const openDiscussionCitationPreview = useCallback(
    (citationParams: {
      readonly targetLabel: string;
      readonly relativePath: string;
      readonly startLine: number | null;
      readonly endLine: number | null;
    }): void => {
      discussionRoomRef.current?.openCitationPreview?.(citationParams);
    },
    [],
  );

  return {
    discussionRoomClient,
    selectedDiscussionIdRef,
    clearSelectedDiscussionId,
    openDiscussionCitationPreview,
    discussionSessionNonce,
    setDiscussionSessionNonce,
    discussionSessions,
    setDiscussionSessions,
    discussionSessionsRef,
    discussionRoomRef,
    seenDiscussionIdsRef,
    renamedDiscussionIdsRef,
    discussionPaneTabRequest,
    setDiscussionPaneTabRequest,
    discussionCompactionBusy,
    focusDiscussionTurn,
    setFocusDiscussionTurn,
    refreshDiscussionSessions,
    handleDiscussionSessionChange,
    handleCreateDiscussionCompaction,
    ...personasCtrl,
  };
}
