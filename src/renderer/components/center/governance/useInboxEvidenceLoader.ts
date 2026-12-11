import { useEffect, useRef, useState } from 'react';
import type { OrchestratorSelection } from '../../../api/orchestratorGovernanceTypes';
import type { OrganizationMotion } from '../../../api/organizationGovernanceTypes';
import type { SuccessorSelection } from '../../../api/organizationSuccessionTypes';
import type { OrganizationGovernanceReader } from './useTeamGovernance';

export type InboxEvidenceRequest =
  | { readonly kind: 'motion'; readonly organizationId: string; readonly teamId: string; readonly motionId: string }
  | { readonly kind: 'teamSelection'; readonly organizationId: string; readonly teamId: string; readonly selectionId: string }
  | { readonly kind: 'orchestratorSelection'; readonly organizationId: string; readonly selectionId: string };

export type LoadedInboxEvidence =
  | { readonly key: string; readonly kind: 'motion'; readonly motion: OrganizationMotion }
  | { readonly key: string; readonly kind: 'teamSelection'; readonly selection: SuccessorSelection }
  | { readonly key: string; readonly kind: 'orchestratorSelection'; readonly selection: OrchestratorSelection };

export function evidenceRequestKey(request: InboxEvidenceRequest): string {
  if (request.kind === 'motion') return `motion:${request.motionId}`;
  if (request.kind === 'teamSelection') return `teamSel:${request.selectionId}`;
  return `orchSel:${request.selectionId}`;
}

export function useInboxEvidenceLoader(reader: OrganizationGovernanceReader): {
  readonly openRequest: InboxEvidenceRequest | null;
  readonly loading: boolean;
  readonly error: boolean;
  readonly loaded: LoadedInboxEvidence | null;
  readonly toggle: (request: InboxEvidenceRequest) => void;
  readonly retry: (request: InboxEvidenceRequest) => void;
  readonly close: () => void;
} {
  const [openRequest, setOpenRequest] = useState<InboxEvidenceRequest | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState<LoadedInboxEvidence | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const loadRequest = async (request: InboxEvidenceRequest): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const key = evidenceRequestKey(request);
    setOpenRequest(request);
    if (loaded?.key === key) {
      setError(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      let result: LoadedInboxEvidence;
      if (request.kind === 'motion') {
        const motion = await reader.getOrganizationMotion(request.organizationId, request.teamId, request.motionId, controller.signal);
        result = { key, kind: 'motion', motion };
      } else if (request.kind === 'teamSelection') {
        const selection = await reader.getOrganizationSuccessorSelection(request.organizationId, request.teamId, request.selectionId, controller.signal);
        result = { key, kind: 'teamSelection', selection };
      } else {
        const selection = await reader.getOrchestratorSelection(request.organizationId, request.selectionId, controller.signal);
        result = { key, kind: 'orchestratorSelection', selection };
      }
      if (!controller.signal.aborted) {
        setLoaded(result);
        setLoading(false);
      }
    } catch {
      if (!controller.signal.aborted) {
        setError(true);
        setLoading(false);
      }
    }
  };

  const toggle = (request: InboxEvidenceRequest): void => {
    if (openRequest !== null && evidenceRequestKey(openRequest) === evidenceRequestKey(request)) {
      controllerRef.current?.abort();
      setOpenRequest(null);
      return;
    }
    void loadRequest(request);
  };

  const retry = (request: InboxEvidenceRequest): void => {
    void loadRequest(request);
  };

  const close = (): void => {
    controllerRef.current?.abort();
    setOpenRequest(null);
  };

  return { openRequest, loading, error, loaded, toggle, retry, close };
}
