import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../../api/gatewayClient';
import type {
  DagMemoryAdmissionReceipt,
  DeferredMemoryDecisionItem,
  MemoryDeferredDecisionAction,
} from '../../../api/types';
import type { GatewayOnlineStatus } from '../../../app/ownerDecisionInboxState';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_INPUT } from '../../../styles/twTokens';
import { ArchiveBookIcon, CheckIcon, ChevronDownIcon, TrashIcon } from '../../icons/MonolineIcons';
import { describeError } from '../../../api/gatewayErrors';

export type MemoryAdmissionClient = Partial<
  Pick<GatewayClient, 'listPendingMemoryAdmissions' | 'decideMemoryAdmission'>
>;

export interface MemoryAdmissionInboxSectionProps {
  readonly client?: MemoryAdmissionClient | undefined;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly refreshNonce?: number | undefined;
  readonly onItemsCountChange?: ((count: number) => void) | undefined;
  readonly onMutationSettled?: (() => void) | undefined;
}

function MemorySettledReceiptCard({
  testId,
  title,
  badgeLabel,
  receipt,
  showCheckIcon,
}: {
  readonly testId: string;
  readonly title: string;
  readonly badgeLabel: string;
  readonly receipt: DagMemoryAdmissionReceipt;
  readonly showCheckIcon: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const promoted = receipt.alexandriaReceipt;
  const bodyText =
    promoted !== null
      ? t('inbox.memory.promotedReceipt', {
          wikilink: promoted.wikilink,
          path: promoted.path,
        })
      : receipt.deferredStatus === 'DEFERRED_HOLD'
        ? t('inbox.memory.heldStatus')
        : t('inbox.memory.discardedStatus');
  return (
    <article
      data-testid={testId}
      role="status"
      className={`${TW_CARD} space-y-1.5 p-4 text-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
          {showCheckIcon ? <CheckIcon className="size-3.5 text-[var(--success)]" /> : null}
          <span>{title}</span>
        </div>
        <span className="rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--success)]">
          {badgeLabel}
        </span>
      </div>
      <p className="text-[11px] text-[var(--muted-foreground)]">{bodyText}</p>
    </article>
  );
}

function MemoryCandidateCard({
  item,
  busyDecisionId,
  receipt,
  errorText,
  onDecide,
}: {
  readonly item: DeferredMemoryDecisionItem;
  readonly busyDecisionId: string | null;
  readonly receipt: DagMemoryAdmissionReceipt | undefined;
  readonly errorText: string | undefined;
  readonly onDecide: (
    decisionId: string,
    action: MemoryDeferredDecisionAction,
    overrides?: { readonly title?: string; readonly targetPath?: string },
  ) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [bodyOpen, setBodyOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftPath, setDraftPath] = useState(item.targetPath);
  const busy = busyDecisionId === item.decisionId;

  if (receipt !== undefined && receipt.deferredStatus !== 'DEFERRED_HOLD') {
    return (
      <MemorySettledReceiptCard
        testId={`memory-receipt-${item.decisionId}`}
        title={item.title}
        badgeLabel={receipt.deferredStatus ?? receipt.disposition}
        receipt={receipt}
        showCheckIcon
      />
    );
  }

  const overrides = editing
    ? { title: draftTitle.trim() || item.title, targetPath: draftPath.trim() || item.targetPath }
    : undefined;

  return (
    <article
      data-testid={`memory-admission-card-${item.decisionId}`}
      className={`${TW_CARD} space-y-3 p-4 text-xs`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ArchiveBookIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <h3 className="font-semibold text-[var(--foreground)]">{item.title}</h3>
            <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--warning)]">
              {item.status}
            </span>
          </div>
          <p className="font-mono text-[11px] text-[var(--muted-foreground)]">{item.targetPath}</p>
        </div>

        <button
          type="button"
          data-testid={`memory-edit-toggle-${item.decisionId}`}
          onClick={() => {
            setEditing((prev) => !prev);
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer text-[11px]`}
        >
          {t('inbox.memory.editToggle')}
        </button>
      </header>

      <p className="rounded-xl bg-[var(--sidebar)] px-3 py-2 text-[11px] leading-relaxed text-[var(--foreground)]">
        <span className="mr-1.5 font-semibold text-[var(--muted-foreground)]">
          {t('inbox.memory.rationaleLabel')}:
        </span>
        {item.rationale}
      </p>

      {receipt !== undefined && receipt.deferredStatus === 'DEFERRED_HOLD' ? (
        <p
          data-testid={`memory-held-notice-${item.decisionId}`}
          role="status"
          className="rounded-xl bg-[var(--secondary)] px-3 py-2 text-[11px] font-medium text-[var(--foreground)]"
        >
          {t('inbox.memory.heldStatus')}
        </p>
      ) : null}

      <dl className="grid grid-cols-1 gap-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2 font-mono text-[11px] tabular-nums sm:grid-cols-2">
        <div>
          <dt className="text-[11px] text-[var(--muted-foreground)]">{t('inbox.memory.provenanceRun')}</dt>
          <dd className="truncate text-[var(--foreground)]">{item.dagRunId}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--muted-foreground)]">{t('inbox.memory.provenanceCommit')}</dt>
          <dd className="truncate text-[var(--foreground)]">{item.provenance.convergedCommitOid.slice(0, 12)}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--muted-foreground)]">{t('inbox.memory.provenanceSeq')}</dt>
          <dd className="text-[var(--foreground)]">#{item.eventSeqRange}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--muted-foreground)]">{t('inbox.memory.provenanceHash')}</dt>
          <dd className="truncate text-[var(--foreground)]">
            {item.provenance.verificationReceiptSha256.slice(0, 16)}…
          </dd>
        </div>
      </dl>

      {editing ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            data-testid={`memory-title-input-${item.decisionId}`}
            value={draftTitle}
            placeholder={t('inbox.memory.titleInput')}
            onChange={(event) => {
              setDraftTitle(event.target.value);
            }}
            className={TW_INPUT}
          />
          <input
            type="text"
            data-testid={`memory-path-input-${item.decisionId}`}
            value={draftPath}
            placeholder={t('inbox.memory.pathInput')}
            onChange={(event) => {
              setDraftPath(event.target.value);
            }}
            className={TW_INPUT}
          />
        </div>
      ) : null}

      <div>
        <button
          type="button"
          data-testid={`memory-body-toggle-${item.decisionId}`}
          aria-expanded={bodyOpen}
          onClick={() => {
            setBodyOpen((prev) => !prev);
          }}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          <span>{t('inbox.memory.bodyToggle')}</span>
          <ChevronDownIcon className={`size-3 transition-transform ${bodyOpen ? 'rotate-180' : ''}`} />
        </button>
        {bodyOpen ? (
          <pre className="codex-scroll mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
            {item.markdownBody}
          </pre>
        ) : null}
      </div>

      {errorText !== undefined ? (
        <p role="alert" className="text-[11px] text-[var(--error)]">
          {errorText}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          data-testid={`memory-discard-btn-${item.decisionId}`}
          disabled={busy}
          onClick={() => {
            onDecide(item.decisionId, 'discard');
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer text-[var(--error)]`}
        >
          <TrashIcon className="size-3.5 shrink-0" />
          <span>{t('inbox.memory.discardBtn')}</span>
        </button>
        <button
          type="button"
          data-testid={`memory-hold-btn-${item.decisionId}`}
          disabled={busy}
          onClick={() => {
            onDecide(item.decisionId, 'hold');
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer`}
        >
          {t('inbox.memory.holdBtn')}
        </button>
        <button
          type="button"
          data-testid={`memory-promote-btn-${item.decisionId}`}
          disabled={busy}
          onClick={() => {
            onDecide(item.decisionId, 'promote_to_alexandria', overrides);
          }}
          className={`${TW_BTN_PRIMARY} cursor-pointer`}
        >
          <CheckIcon className="size-3.5 shrink-0" />
          <span>{t(busy ? 'inbox.memory.promoting' : 'inbox.memory.promoteBtn')}</span>
        </button>
      </div>
    </article>
  );
}

export function MemoryAdmissionInboxSection({
  client,
  gatewayHealth,
  refreshNonce = 0,
  onItemsCountChange,
  onMutationSettled,
}: MemoryAdmissionInboxSectionProps): ReactElement | null {
  const { t } = useTranslation();
  const [items, setItems] = useState<readonly DeferredMemoryDecisionItem[]>([]);
  const [receiptsById, setReceiptsById] = useState<
    Readonly<Record<string, DagMemoryAdmissionReceipt>>
  >({});
  const [errorById, setErrorById] = useState<Readonly<Record<string, string>>>({});
  const [busyDecisionId, setBusyDecisionId] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadPending = useCallback(async (signal?: AbortSignal): Promise<void> => {
    const fetchPending = client?.listPendingMemoryAdmissions;
    if (gatewayHealth !== 'online' || fetchPending === undefined) {
      return;
    }
    try {
      const response = await fetchPending.call(client, signal);
      if (signal?.aborted || !mountedRef.current) return;
      setItems(response.items);
      onItemsCountChange?.(response.items.length);
    } catch {
      if (!signal?.aborted && mountedRef.current) {
        onItemsCountChange?.(0);
      }
    }
  }, [client, gatewayHealth, onItemsCountChange]);

  useEffect(() => {
    const controller = new AbortController();
    void loadPending(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadPending, refreshNonce]);

  const handleDecide = async (
    decisionId: string,
    action: MemoryDeferredDecisionAction,
    overrides?: { readonly title?: string; readonly targetPath?: string },
  ): Promise<void> => {
    const decide = client?.decideMemoryAdmission;
    if (gatewayHealth !== 'online' || decide === undefined || busyDecisionId !== null) {
      return;
    }
    setBusyDecisionId(decisionId);
    setErrorById((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => key !== decisionId)),
    );
    try {
      const receipt = await decide.call(client, decisionId, {
        action,
        title: overrides?.title ?? null,
        targetPath: overrides?.targetPath ?? null,
      });
      if (!mountedRef.current) return;
      setReceiptsById((prev) => ({ ...prev, [decisionId]: receipt }));
      onMutationSettled?.();
      await loadPending();
    } catch (error: unknown) {
      if (mountedRef.current) {
        setErrorById((prev) => ({
          ...prev,
          [decisionId]:
            describeError(error, t('inbox.memory.actionFailed')),
        }));
      }
    } finally {
      if (mountedRef.current) {
        setBusyDecisionId(null);
      }
    }
  };

  if (items.length === 0 && Object.keys(receiptsById).length === 0) {
    return null;
  }

  return (
    <section
      data-testid="inbox-memory-admissions-section"
      aria-label={t('inbox.memory.sectionTitle')}
      className="space-y-3"
    >
      <div className="space-y-0.5">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">
          {t('inbox.memory.sectionTitle')}
        </h2>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t('inbox.memory.sectionSubtitle')}
        </p>
      </div>
      <div className="space-y-3">
        {items.map((item) => (
          <MemoryCandidateCard
            key={item.decisionId}
            item={item}
            busyDecisionId={busyDecisionId}
            receipt={receiptsById[item.decisionId]}
            errorText={errorById[item.decisionId]}
            onDecide={(id, action, overrides) => {
              void handleDecide(id, action, overrides);
            }}
          />
        ))}
        {Object.entries(receiptsById)
          .filter(([id]) => !items.some((i) => i.decisionId === id))
          .map(([id, receipt]) => (
            <MemorySettledReceiptCard
              key={`settled-${id}`}
              testId={`memory-receipt-${id}`}
              title={receipt.candidateSlug}
              badgeLabel={receipt.deferredStatus ?? receipt.disposition}
              receipt={receipt}
              showCheckIcon={false}
            />
          ))}
      </div>
    </section>
  );
}
