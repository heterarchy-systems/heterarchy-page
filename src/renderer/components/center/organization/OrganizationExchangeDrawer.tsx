import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { ArrowRightIcon, CheckIcon, FolderOpenIcon } from '../../icons/MonolineIcons';
import type {
  CollaborationDirectedEdge,
  CollaborationExchangeKind,
  CollaborationExchangeRecord,
  CollaborationUnitNode,
} from './organizationViewContracts';

export interface OrganizationExchangeDrawerProps {
  readonly exchanges: readonly CollaborationExchangeRecord[];
  readonly edges?: readonly CollaborationDirectedEdge[] | undefined;
  readonly units?: readonly CollaborationUnitNode[] | undefined;
  readonly selectedEdgeId: string | null;
  readonly selectedTeamId: string | null;
  readonly onClearFilter: () => void;
  readonly onSelectTeamFolder: (teamId: string, profileId?: string | null) => void;
}

const DEFAULT_VISIBLE_LIMIT = 8;

const KIND_BADGE_STYLES = {
  delivery: {
    labelKey: 'organization.collab.kindDelivery',
    className: 'bg-[var(--link-soft)] text-[var(--link)]',
  },
  request: {
    labelKey: 'organization.collab.kindRequest',
    className: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  },
} as const satisfies Record<
  CollaborationExchangeKind,
  { readonly labelKey: string; readonly className: string }
>;

function compareExchangesNewestFirst(
  a: CollaborationExchangeRecord,
  b: CollaborationExchangeRecord,
): number {
  if (a.timestampMs !== b.timestampMs) return b.timestampMs - a.timestampMs;
  if (a.seq !== null && b.seq !== null && a.seq !== b.seq) return b.seq - a.seq;
  return b.id.localeCompare(a.id);
}

function formatExchangeTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--';
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function filterVisibleExchanges(
  exchanges: readonly CollaborationExchangeRecord[],
  edges: readonly CollaborationDirectedEdge[] | undefined,
  units: readonly CollaborationUnitNode[] | undefined,
  selectedEdgeId: string | null,
  selectedTeamId: string | null,
): readonly CollaborationExchangeRecord[] {
  if (selectedEdgeId !== null) {
    const matchedEdge = edges?.find((edge) => edge.edgeId === selectedEdgeId);
    if (matchedEdge !== undefined) {
      return [...matchedEdge.exchanges].sort(compareExchangesNewestFirst);
    }
    return exchanges
      .filter((item) => `${item.fromUnitId}->${item.toUnitId}` === selectedEdgeId)
      .sort(compareExchangesNewestFirst);
  }
  if (selectedTeamId !== null) {
    const unit = units?.find((item) => item.teamId === selectedTeamId);
    const teamUnitId = unit?.unitId ?? selectedTeamId;
    return exchanges
      .filter(
        (item) =>
          item.toTeamId === selectedTeamId ||
          item.fromUnitId === teamUnitId ||
          item.toUnitId === teamUnitId,
      )
      .sort(compareExchangesNewestFirst);
  }
  return [...exchanges].sort(compareExchangesNewestFirst).slice(0, DEFAULT_VISIBLE_LIMIT);
}

function ExchangeActorPath({
  exchange,
}: {
  readonly exchange: CollaborationExchangeRecord;
}): ReactElement {
  const showFromMember =
    exchange.fromMemberName.length > 0 && exchange.fromMemberName !== exchange.fromUnitName;
  const showToMember =
    exchange.toMemberName.length > 0 && exchange.toMemberName !== exchange.toUnitName;
  return (
    <span className="inline-flex items-center gap-1 shrink-0 text-xs text-[var(--foreground)]">
      <span className="font-semibold">{exchange.fromUnitName}</span>
      {showFromMember ? (
        <span className="text-[11px] text-[var(--muted-foreground)]">
          ({exchange.fromMemberName})
        </span>
      ) : null}
      <ArrowRightIcon className="w-3 h-3 shrink-0 text-[var(--muted-foreground)]" />
      <span className="font-semibold">{exchange.toUnitName}</span>
      {showToMember ? (
        <span className="text-[11px] text-[var(--muted-foreground)]">
          ({exchange.toMemberName})
        </span>
      ) : null}
    </span>
  );
}

function ExchangeRow({
  exchange,
  onSelectTeamFolder,
}: {
  readonly exchange: CollaborationExchangeRecord;
  readonly onSelectTeamFolder: (teamId: string, profileId?: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const kindStyle = KIND_BADGE_STYLES[exchange.kind];
  const targetTeamId = exchange.toTeamId;
  const trimmedPreview = exchange.promptPreview.trim();
  const hasDistinctPreview = trimmedPreview.length > 0 && trimmedPreview !== exchange.summary;

  return (
    <li
      data-testid={`org-collab-exchange-${exchange.id}`}
      className="px-5 py-1.5 hover:bg-[var(--sidebar)]/55 transition-colors duration-150"
    >
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${kindStyle.className}`}
          >
            {t(kindStyle.labelKey)}
          </span>
          {exchange.inFlight ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--link)] shrink-0">
              <span className="relative flex w-1.5 h-1.5">
                <span className="dag-running-dot-ring absolute inset-0 rounded-full bg-[var(--link)]" />
                <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-[var(--link)]" />
              </span>
              <span>{t('organization.collab.legendInFlight')}</span>
            </span>
          ) : null}
          <ExchangeActorPath exchange={exchange} />
          <button
            type="button"
            disabled={!hasDistinctPreview}
            aria-expanded={hasDistinctPreview ? expanded : undefined}
            title={exchange.summary}
            onClick={() => setExpanded((prev) => !prev)}
            className={`min-w-0 flex-1 text-left text-xs text-[var(--muted-foreground)] truncate ${
              hasDistinctPreview ? 'cursor-pointer hover:text-[var(--foreground)]' : 'cursor-default'
            }`}
          >
            {exchange.summary}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {exchange.sha256 !== null ? (
            <span
              title={t('organization.folder.verifiedPromptSha', { sha: exchange.sha256.slice(0, 12) })}
              className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--success-soft)] font-mono text-[10px] font-medium tabular-nums text-[var(--success)]"
            >
              <CheckIcon className="w-2.5 h-2.5" />
              <span>{exchange.sha256.slice(0, 8)}</span>
            </span>
          ) : null}
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {exchange.seq !== null ? `#${String(exchange.seq)} · ` : ''}
            {formatExchangeTime(exchange.timestampMs)}
          </span>
          {targetTeamId !== null ? (
            <button
              type="button"
              data-testid={`org-collab-jump-${exchange.id}`}
              onClick={() => onSelectTeamFolder(targetTeamId, exchange.toProfileId)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <FolderOpenIcon className="w-3 h-3" />
              <span>{t('organization.collab.jumpToMember')}</span>
              <ArrowRightIcon className="w-3 h-3" />
            </button>
          ) : null}
        </div>
      </div>

      {expanded && hasDistinctPreview ? (
        <p className="mt-1.5 pl-2 text-[11px] leading-relaxed text-[var(--muted-foreground)] whitespace-pre-wrap max-w-[85ch]">
          {trimmedPreview}
        </p>
      ) : null}
    </li>
  );
}

/** Flat hairline-divided chronological log of cross-team artifact deliveries and requests. */
export function OrganizationExchangeDrawer({
  exchanges,
  edges,
  units,
  selectedEdgeId,
  selectedTeamId,
  onClearFilter,
  onSelectTeamFolder,
}: OrganizationExchangeDrawerProps): ReactElement | null {
  const { t } = useTranslation();
  if (exchanges.length === 0) return null;

  const isFiltered = selectedEdgeId !== null || selectedTeamId !== null;
  const visibleExchanges = filterVisibleExchanges(
    exchanges,
    edges,
    units,
    selectedEdgeId,
    selectedTeamId,
  );

  return (
    <section
      aria-label={t('organization.collab.exchangeLogTitle', { count: visibleExchanges.length })}
      data-testid="org-collab-exchange-drawer"
      className="border-t border-[var(--card-border)] bg-[var(--sidebar)]/25"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-1.5 border-b border-[var(--card-border)]">
        <h4 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('organization.collab.exchangeLogTitle', { count: visibleExchanges.length })}
        </h4>
        {isFiltered ? (
          <button
            type="button"
            data-testid="org-collab-clear-filter"
            onClick={onClearFilter}
            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {t('organization.collab.clearEdgeFilter')}
          </button>
        ) : null}
      </div>

      <ul className="max-h-40 overflow-y-auto codex-scroll divide-y divide-[var(--card-border)]">
        {visibleExchanges.map((exchange) => (
          <ExchangeRow
            key={exchange.id}
            exchange={exchange}
            onSelectTeamFolder={onSelectTeamFolder}
          />
        ))}
      </ul>
    </section>
  );
}
