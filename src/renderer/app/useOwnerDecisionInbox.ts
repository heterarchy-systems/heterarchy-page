import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import {
  deriveInboxBadgeState,
  deriveInboxSwitcherState,
  reconcileRefusalsAfterInboxRead,
  type ClosingRefusalEntry,
  type GatewayOnlineStatus,
  type GovernanceDeepLinkTarget,
  type InboxBadgeState,
  type InboxLoadState,
  type InboxSwitcherState,
  type OrganizationGovernanceFocus,
  type ResolvedDecisionReceipt,
} from './ownerDecisionInboxState';

const INBOX_POLL_INTERVAL_MS = 15_000;

function isAbortFailure(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  return (
    (error instanceof Error || (typeof DOMException !== 'undefined' && error instanceof DOMException)) &&
    error.name === 'AbortError'
  );
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function useInboxVisibilityPolling(params: {
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly skipInitialFetch?: boolean | undefined;
  readonly minValidSeqRef: RefObject<number>;
  readonly seqRef: RefObject<number>;
  readonly activeControllerRef: RefObject<AbortController | null>;
  readonly executeRead: () => Promise<void>;
}): void {
  const { gatewayHealth, skipInitialFetch, minValidSeqRef, seqRef, activeControllerRef, executeRead } = params;
  useEffect(() => {
    if (gatewayHealth !== 'online') {
      minValidSeqRef.current = seqRef.current;
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
      return;
    }
    if (skipInitialFetch === true) return;
    let timerId: ReturnType<typeof setInterval> | null = null;
    const startIfVisible = (): void => {
      if (!isDocumentVisible()) return;
      void executeRead();
      if (timerId === null) {
        timerId = setInterval(() => {
          if (isDocumentVisible()) void executeRead();
        }, INBOX_POLL_INTERVAL_MS);
      }
    };
    const onVisibility = (): void => {
      if (isDocumentVisible()) startIfVisible();
      else if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };
    startIfVisible();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerId !== null) clearInterval(timerId);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      activeControllerRef.current?.abort();
    };
  }, [gatewayHealth, skipInitialFetch, minValidSeqRef, seqRef, activeControllerRef, executeRead]);
}

export interface OwnerDecisionInboxController {
  readonly loadState: InboxLoadState;
  readonly badgeState: InboxBadgeState;
  readonly switcherState: InboxSwitcherState;
  readonly closingRefusals: ReadonlyMap<string, ClosingRefusalEntry>;
  readonly retainedDriftNotes: ReadonlyMap<string, string>;
  readonly resolvedReceipts: readonly ResolvedDecisionReceipt[];
  readonly governanceFocus: OrganizationGovernanceFocus | null;
  readonly refresh: (mode?: 'replace') => Promise<void>;
  readonly notifyMutationSettled: () => void;
  readonly recordClosingRefusal: (decisionId: string, message: string) => void;
  readonly recordResolvedReceipt: (receipt: ResolvedDecisionReceipt) => void;
  readonly dismissReceipt: (decisionId: string) => void;
  /** Receipts last until dismissed or until the view showing them is left. */
  readonly clearReceipts: () => void;
  readonly openGovernanceFocus: (target: GovernanceDeepLinkTarget) => void;
  readonly consumeGovernanceFocus: () => void;
}

export function useOwnerDecisionInbox(params: {
  readonly client: Pick<GatewayClient, 'getOwnerDecisionInbox'>;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly skipInitialFetch?: boolean | undefined;
  readonly onOpenGovernanceProject: (projectId: string) => void;
}): OwnerDecisionInboxController {
  const { client, gatewayHealth, skipInitialFetch, onOpenGovernanceProject } = params;
  const [loadState, setLoadState] = useState<InboxLoadState>({ kind: 'loading' });
  const [closingRefusals, setClosingRefusals] = useState<ReadonlyMap<string, ClosingRefusalEntry>>(
    () => new Map(),
  );
  const [retainedDriftNotes, setRetainedDriftNotes] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [resolvedReceipts, setResolvedReceipts] = useState<readonly ResolvedDecisionReceipt[]>([]);
  const [governanceFocus, setGovernanceFocus] = useState<OrganizationGovernanceFocus | null>(null);
  const [seenGatewayHealth, setSeenGatewayHealth] = useState(gatewayHealth);
  if (seenGatewayHealth !== gatewayHealth) {
    setSeenGatewayHealth(gatewayHealth);
    // Any online/offline boundary invalidates prior counts until a fresh online read lands.
    setLoadState({ kind: 'loading' });
  }

  const seqRef = useRef(0);
  const minValidSeqRef = useRef(0);
  const focusNonceRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const gatewayHealthRef = useRef(gatewayHealth);
  const closingRef = useRef(closingRefusals);
  const retainedRef = useRef(retainedDriftNotes);

  useEffect(() => {
    gatewayHealthRef.current = gatewayHealth;
    closingRef.current = closingRefusals;
    retainedRef.current = retainedDriftNotes;
  });

  const executeRead = useCallback(async (mode?: 'replace'): Promise<void> => {
    const isOnline = (): boolean => gatewayHealthRef.current === 'online';
    if (!isOnline()) return;
    if (mode === 'replace') setLoadState({ kind: 'loading' });
    activeControllerRef.current?.abort();
    const controller = new AbortController();
    activeControllerRef.current = controller;
    const readSeq = ++seqRef.current;
    const readIssuedAtMs = Date.now();
    const isStale = (): boolean =>
      controller.signal.aborted || !isOnline() || readSeq !== seqRef.current || readSeq <= minValidSeqRef.current;

    try {
      const inbox = await client.getOwnerDecisionInbox(controller.signal);
      if (isStale()) return;
      const reconciled = reconcileRefusalsAfterInboxRead({
        closingRefusals: closingRef.current,
        retainedDriftNotes: retainedRef.current,
        inbox,
        readSeq,
        readIssuedAtMs,
      });
      closingRef.current = reconciled.closingRefusals;
      retainedRef.current = reconciled.retainedDriftNotes;
      setClosingRefusals(reconciled.closingRefusals);
      setRetainedDriftNotes(reconciled.retainedDriftNotes);
      setLoadState({ kind: 'loaded', inbox });
    } catch (error: unknown) {
      if (isStale() || isAbortFailure(error, controller.signal)) return;
      const message = error instanceof Error ? error.message : String(error);
      setLoadState({ kind: 'error', message });
    }
  }, [client]);

  useInboxVisibilityPolling({ gatewayHealth, skipInitialFetch, minValidSeqRef, seqRef, activeControllerRef, executeRead });

  const notifyMutationSettled = useCallback((): void => {
    minValidSeqRef.current = seqRef.current;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
    void executeRead();
  }, [executeRead]);

  const recordClosingRefusal = useCallback((decisionId: string, message: string): void => {
    const entry: ClosingRefusalEntry = { decisionId, refusedAtMs: Date.now(), seqAtRefusal: seqRef.current, message };
    const nextClosing = new Map(closingRef.current);
    nextClosing.set(decisionId, entry);
    closingRef.current = nextClosing;
    setClosingRefusals(nextClosing);
    if (retainedRef.current.has(decisionId)) {
      const nextRetained = new Map(retainedRef.current);
      nextRetained.delete(decisionId);
      retainedRef.current = nextRetained;
      setRetainedDriftNotes(nextRetained);
    }
  }, []);

  const recordResolvedReceipt = useCallback((receipt: ResolvedDecisionReceipt): void => {
    setResolvedReceipts((prev) => [receipt, ...prev.filter((item) => item.decisionId !== receipt.decisionId)]);
    if (closingRef.current.has(receipt.decisionId)) {
      const nextClosing = new Map(closingRef.current);
      nextClosing.delete(receipt.decisionId);
      closingRef.current = nextClosing;
      setClosingRefusals(nextClosing);
    }
    if (retainedRef.current.has(receipt.decisionId)) {
      const nextRetained = new Map(retainedRef.current);
      nextRetained.delete(receipt.decisionId);
      retainedRef.current = nextRetained;
      setRetainedDriftNotes(nextRetained);
    }
  }, []);

  const dismissReceipt = useCallback((decisionId: string): void => {
    setResolvedReceipts((prev) => prev.filter((item) => item.decisionId !== decisionId));
  }, []);

  const clearReceipts = useCallback((): void => {
    setResolvedReceipts([]);
  }, []);

  const openGovernanceFocus = useCallback(
    (target: GovernanceDeepLinkTarget): void => {
      const nextNonce = ++focusNonceRef.current;
      onOpenGovernanceProject(target.projectId);
      setGovernanceFocus({
        teamId: target.teamId,
        decisionId: target.decisionId,
        nonce: nextNonce,
      });
    },
    [onOpenGovernanceProject],
  );

  const consumeGovernanceFocus = useCallback((): void => {
    setGovernanceFocus(null);
  }, []);

  return {
    loadState,
    badgeState: deriveInboxBadgeState(loadState, gatewayHealth),
    switcherState: deriveInboxSwitcherState(loadState, gatewayHealth),
    closingRefusals,
    retainedDriftNotes,
    resolvedReceipts,
    governanceFocus,
    refresh: executeRead,
    notifyMutationSettled,
    recordClosingRefusal,
    recordResolvedReceipt,
    dismissReceipt,
    clearReceipts,
    openGovernanceFocus,
    consumeGovernanceFocus,
  };
}
