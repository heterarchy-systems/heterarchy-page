import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  inboxItemDecisionId,
  inboxItemOpenedAtMs,
  type GatewayOpenOwnerDecisionItem,
} from '../../api/ownerDecisionInboxTypes';
import type { OwnerDecisionInboxController } from '../../app/useOwnerDecisionInbox';
import type { GatewayOnlineStatus, ResolvedDecisionReceipt } from '../../app/ownerDecisionInboxState';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import type { ScheduleOccurrenceResolution } from '../../api/types';
import { useNow } from './missions/useNow';
import { formatDateTime } from './organizationLedgerUi';
import { OwnerInboxDecisionCard, type OwnerInboxCardCallbacks } from './governance/OwnerInboxDecisionCard';
import { OperationalEscalationsInboxSection } from './governance/OperationalEscalationsInboxSection';
import type { OrganizationGovernanceAccess } from './governance/useTeamGovernance';
import { useGovernanceFocusTarget } from './governance/useGovernanceFocusTarget';
import {
  MemoryAdmissionInboxSection,
  type MemoryAdmissionClient,
} from './governance/MemoryAdmissionInboxSection';

export interface DecisionInboxFocusTarget {
  readonly organizationId: string;
  readonly decisionId: string;
  readonly nonce: number;
}

export interface DecisionInboxViewProps {
  readonly client?: MemoryAdmissionClient | undefined;
  readonly inbox: OwnerDecisionInboxController;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly governance: OrganizationGovernanceAccess;
  readonly profiles: readonly AgentProfileView[];
  readonly unreadNotificationCount?: number | undefined;
  readonly focusTarget?: DecisionInboxFocusTarget | null | undefined;
  readonly onFocusConsumed?: (() => void) | undefined;
  readonly onOpenNotifications?: (() => void) | undefined;
  readonly canResumeProject?: ((workspaceId: string, projectId: string | null) => boolean) | undefined;
  readonly onOpenDagRun?: ((dagRunId: string, workspaceId: string) => void) | undefined;
  readonly onResumeDagRun?: ((workspaceId: string, dagRunId: string, projectId: string | null, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortDagRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onResolveScheduleOccurrence?: ((occurrenceId: string, resolution: ScheduleOccurrenceResolution) => Promise<void>) | undefined;
  readonly onOpenScheduled?: (() => void) | undefined;
}

type MergedInboxRow =
  | { readonly kind: 'open'; readonly decisionId: string; readonly sortAtMs: number; readonly item: GatewayOpenOwnerDecisionItem }
  | { readonly kind: 'receipt'; readonly decisionId: string; readonly sortAtMs: number; readonly receipt: ResolvedDecisionReceipt };

export function ResolvedReceiptCard(props: {
  readonly receipt: ResolvedDecisionReceipt;
  readonly onOpenGovernance: OwnerInboxCardCallbacks['onOpenGovernance'];
  readonly onDismiss: (decisionId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { receipt } = props;
  const scope = receipt.teamName !== null ? ` · ${receipt.teamName}` : '';
  return (
    <article
      data-testid={`inbox-receipt-${receipt.decisionId}`}
      role="status"
      className={`${TW_CARD} p-4 flex flex-wrap items-center justify-between gap-3`}
    >
      <div className="space-y-0.5 min-w-0">
        <p className="text-xs font-semibold text-[var(--foreground)]">
          {t('inbox.item.resolvedReceiptTitle', { resolution: receipt.resolutionLabel })}
        </p>
        <p className="text-xs text-[var(--muted-foreground)] truncate">{receipt.heading}</p>
        <p className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
          {t('inbox.item.resolvedReceiptMeta', {
            org: receipt.organizationName,
            scope,
            time: receipt.closedAtMs !== null ? formatDateTime(receipt.closedAtMs) : '',
          })}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {receipt.projectId !== null ? (
          <button
            type="button"
            onClick={() => {
              if (receipt.projectId !== null) {
                props.onOpenGovernance({
                  projectId: receipt.projectId,
                  teamId: receipt.teamId,
                  decisionId: receipt.decisionId,
                });
              }
            }}
            className={TW_BTN_SECONDARY}
          >
            {t('inbox.item.openGovernance')}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            props.onDismiss(receipt.decisionId);
          }}
          className={TW_BTN_SECONDARY}
        >
          {t('inbox.item.dismissReceipt')}
        </button>
      </div>
    </article>
  );
}

export function DecisionInboxView(props: DecisionInboxViewProps): ReactElement {
  const { t } = useTranslation();
  const { inbox, gatewayHealth, governance, profiles, onFocusConsumed } = props;
  const [memoryRefreshNonce, setMemoryRefreshNonce] = useState(0);
  const [pendingMemoryCount, setPendingMemoryCount] = useState(0);
  const nowMs = useNow();
  const { clearReceipts } = inbox;
  const handledFocusNonceRef = useRef<number | null>(null);
  const focusTarget = props.focusTarget ?? null;
  const loadedDecisions = inbox.loadState.kind === 'loaded' ? inbox.loadState.inbox.decisions : null;
  const loadedEscalations =
    inbox.loadState.kind === 'loaded' ? inbox.loadState.inbox.dagRunEscalations : [];
  const loadedScheduleCircuits =
    inbox.loadState.kind === 'loaded' ? inbox.loadState.inbox.scheduleCircuits : [];
  const focusTargetPresent =
    focusTarget !== null &&
    !inbox.resolvedReceipts.some(
      (receipt) => receipt.decisionId.toLowerCase() === focusTarget.decisionId.toLowerCase(),
    ) &&
    loadedDecisions?.some(
      (item) =>
        inboxItemDecisionId(item).toLowerCase() === focusTarget.decisionId.toLowerCase() &&
        item.organization.organizationId.toLowerCase() === focusTarget.organizationId.toLowerCase(),
    ) === true;
  useEffect(() => clearReceipts, [clearReceipts]);
  useGovernanceFocusTarget({
    focusDecisionId: focusTarget?.decisionId,
    focusNonce: focusTarget?.nonce,
    ready: focusTargetPresent,
  });
  useEffect(() => {
    if (
      focusTarget === null ||
      !focusTargetPresent ||
      handledFocusNonceRef.current === focusTarget.nonce
    ) {
      return;
    }
    handledFocusNonceRef.current = focusTarget.nonce;
    onFocusConsumed?.();
  }, [focusTarget, focusTargetPresent, onFocusConsumed]);

  const callbacks: OwnerInboxCardCallbacks = {
    reader: governance.reader,
    commands: governance.commands,
    onResolved: inbox.recordResolvedReceipt,
    onClosingRefusal: inbox.recordClosingRefusal,
    onMutationSettled: inbox.notifyMutationSettled,
    onOpenGovernance: inbox.openGovernanceFocus,
  };

  const rows = useMemo((): readonly MergedInboxRow[] => {
    const receiptIds = new Set(inbox.resolvedReceipts.map((r) => r.decisionId));
    const openRows: MergedInboxRow[] =
      inbox.loadState.kind === 'loaded'
        ? inbox.loadState.inbox.decisions
            .filter((item) => !receiptIds.has(inboxItemDecisionId(item)))
            .map((item) => ({
              kind: 'open',
              decisionId: inboxItemDecisionId(item),
              sortAtMs: inboxItemOpenedAtMs(item),
              item,
            }))
        : [];
    const receiptRows: MergedInboxRow[] = inbox.resolvedReceipts.map((receipt) => ({
      kind: 'receipt',
      decisionId: receipt.decisionId,
      sortAtMs: receipt.sortAnchorOpenedAtMs,
      receipt,
    }));
    return [...openRows, ...receiptRows].sort(
      (left, right) => left.sortAtMs - right.sortAtMs || left.decisionId.localeCompare(right.decisionId),
    );
  }, [inbox.loadState, inbox.resolvedReceipts]);

  const renderBody = (): ReactElement | null => {
    if (gatewayHealth !== 'online') {
      return (
        <div data-testid="inbox-status-offline" className={`${TW_CARD} p-6 text-xs text-[var(--muted-foreground)]`}>
          {t('inbox.status.offline')}
        </div>
      );
    }
    if (inbox.loadState.kind === 'error') {
      return (
        <div data-testid="inbox-status-error" role="alert" className={`${TW_CARD} p-6 flex flex-wrap items-center justify-between gap-3`}>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--error)]">{t('inbox.status.loadFailed')}</p>
            <p className="text-[11px] text-[var(--muted-foreground)]">{inbox.loadState.message}</p>
          </div>
          <button type="button" onClick={() => { void inbox.refresh(); }} className={TW_BTN_SECONDARY}>
            {t('common.retry')}
          </button>
        </div>
      );
    }
    if (inbox.loadState.kind === 'loading') {
      return (
        <div data-testid="inbox-status-loading" className={`${TW_CARD} p-6 text-xs text-[var(--muted-foreground)]`}>
          {t('inbox.status.loading')}
        </div>
      );
    }
    if (rows.length === 0) {
      if (
        pendingMemoryCount > 0 ||
        loadedEscalations.length > 0 ||
        loadedScheduleCircuits.length > 0
      ) {
        return null;
      }
      return (
        <div data-testid="inbox-status-empty" className={`${TW_CARD} p-6 text-xs text-[var(--muted-foreground)]`}>
          {t('inbox.status.empty')}
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {rows.map((row) =>
          row.kind === 'receipt' ? (
            <ResolvedReceiptCard
              key={row.decisionId}
              receipt={row.receipt}
              onOpenGovernance={inbox.openGovernanceFocus}
              onDismiss={inbox.dismissReceipt}
            />
          ) : (
            <OwnerInboxDecisionCard
              key={row.decisionId}
              item={row.item}
              profiles={profiles}
              nowMs={nowMs}
              closingRefusal={inbox.closingRefusals.get(row.decisionId) ?? null}
              retainedDriftNote={inbox.retainedDriftNotes.get(row.decisionId) ?? null}
              callbacks={callbacks}
            />
          ),
        )}
      </div>
    );
  };

  return (
    <section aria-label={t('inbox.title')} data-testid="decision-inbox-view" className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full max-w-4xl mx-auto px-8 py-6 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-[var(--foreground)]">{t('inbox.title')}</h1>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('inbox.subtitle')}</p>
            <p className="text-[11px] text-[var(--muted-foreground)]">{t('inbox.triageSeparationNote')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {props.onOpenNotifications !== undefined ? (
              <button
                type="button"
                data-testid="inbox-open-notifications-btn"
                onClick={props.onOpenNotifications}
                className={`${TW_BTN_SECONDARY} tabular-nums`}
              >
                {t('inbox.openNotifications', { count: props.unreadNotificationCount ?? 0 })}
              </button>
            ) : null}
            <button
              type="button"
              disabled={gatewayHealth !== 'online'}
              onClick={() => {
                setMemoryRefreshNonce((prev) => prev + 1);
                void inbox.refresh();
              }}
              className={TW_BTN_SECONDARY}
            >
              {t('inbox.refresh')}
            </button>
          </div>
        </header>
        {focusTarget !== null && loadedDecisions !== null && !focusTargetPresent ? (
          <p role="status" data-testid="inbox-focus-unavailable" className="text-xs text-[var(--muted-foreground)]">
            {t('inbox.status.focusUnavailable')}
          </p>
        ) : null}
        {gatewayHealth === 'online' ? (
          <OperationalEscalationsInboxSection
            dagRunEscalations={loadedEscalations}
            scheduleCircuits={loadedScheduleCircuits}
            gatewayHealth={gatewayHealth}
            nowMs={nowMs}
            canResumeProject={props.canResumeProject}
            onOpenDagRun={props.onOpenDagRun}
            onResumeDagRun={props.onResumeDagRun}
            onAbortDagRun={props.onAbortDagRun}
            onResolveScheduleOccurrence={props.onResolveScheduleOccurrence}
            onOpenScheduled={props.onOpenScheduled}
            onMutationSettled={inbox.notifyMutationSettled}
          />
        ) : null}
        {renderBody()}
        {gatewayHealth === 'online' ? (
          <MemoryAdmissionInboxSection
            client={props.client}
            gatewayHealth={gatewayHealth}
            refreshNonce={memoryRefreshNonce}
            onItemsCountChange={setPendingMemoryCount}
            onMutationSettled={inbox.notifyMutationSettled}
          />
        ) : null}
      </div>
    </section>
  );
}
