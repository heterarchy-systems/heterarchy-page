import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY, TW_FOCUS_RING, TW_SUB_CARD } from '../../../styles/twTokens';
import { ArrowRightIcon, FolderOpenIcon } from '../../icons/MonolineIcons';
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
    className: 'border border-[var(--success)]/25 bg-[var(--success-soft)] text-[var(--success)]',
  },
  request: {
    labelKey: 'organization.collab.kindRequest',
    className: 'border border-[var(--warning)]/25 bg-[var(--warning-soft)] text-[var(--warning)]',
  },
} as const satisfies Record<CollaborationExchangeKind, { readonly labelKey: string; readonly className: string }>;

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
    const scoped = exchanges.filter(
      (item) => `${item.fromUnitId}->${item.toUnitId}` === selectedEdgeId,
    );
    return scoped.sort(compareExchangesNewestFirst);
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
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--foreground)]">
      <span className="font-semibold">{exchange.fromUnitName}</span>
      {exchange.fromMemberName.length > 0 ? (
        <span className="text-[var(--muted-foreground)]">({exchange.fromMemberName})</span>
      ) : null}
      <ArrowRightIcon className="h-3 w-3 shrink-0 text-[var(--muted-foreground)]" />
      <span className="font-semibold">{exchange.toUnitName}</span>
      {exchange.toMemberName.length > 0 ? (
        <span className="text-[var(--muted-foreground)]">({exchange.toMemberName})</span>
      ) : null}
    </div>
  );
}

function ExchangePromptPreview({
  promptPreview,
  sha256,
}: {
  readonly promptPreview: string;
  readonly sha256: string | null;
}): ReactElement | null {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const trimmed = promptPreview.trim();
  if (trimmed.length === 0 && sha256 === null) return null;
  const canExpand = trimmed.length > 140;

  return (
    <div className="space-y-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-2">
      {trimmed.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            if (canExpand) setExpanded((prev) => !prev);
          }}
          className={`w-full text-left text-[11px] leading-relaxed text-[var(--muted-foreground)] ${
            expanded ? 'whitespace-pre-wrap' : 'line-clamp-2'
          } ${canExpand ? 'cursor-pointer hover:text-[var(--foreground)]' : 'cursor-default'}`}
        >
          {trimmed}
        </button>
      ) : null}
      {sha256 !== null ? (
        <div className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          {t('organization.folder.verifiedPromptSha', { sha: sha256.slice(0, 8) })}
        </div>
      ) : null}
    </div>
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
  const kindStyle = KIND_BADGE_STYLES[exchange.kind];
  const targetTeamId = exchange.toTeamId;

  return (
    <li
      data-testid={`org-collab-exchange-${exchange.id}`}
      className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${kindStyle.className}`}
          >
            {t(kindStyle.labelKey)}
          </span>
          {exchange.inFlight ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--link)]/25 bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--link)]">
              <span className="relative flex h-2 w-2">
                <span className="dag-running-dot-ring absolute inset-0 rounded-full bg-[var(--link)]" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--link)]" />
              </span>
              <span>{t('organization.collab.legendInFlight')}</span>
            </span>
          ) : null}
          <ExchangeActorPath exchange={exchange} />
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          {exchange.seq !== null ? <span>#{String(exchange.seq)}</span> : null}
          <span>{formatExchangeTime(exchange.timestampMs)}</span>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[var(--foreground)]">{exchange.summary}</p>

      <ExchangePromptPreview promptPreview={exchange.promptPreview} sha256={exchange.sha256} />

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] text-[var(--muted-foreground)]">{exchange.runTitle}</span>
        {targetTeamId !== null ? (
          <button
            type="button"
            data-testid={`org-collab-jump-${exchange.id}`}
            onClick={() => onSelectTeamFolder(targetTeamId, exchange.toProfileId)}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
          >
            <FolderOpenIcon className="h-3.5 w-3.5" />
            <span>{t('organization.collab.jumpToMember')}</span>
            <ArrowRightIcon className="h-3 w-3" />
          </button>
        ) : null}
      </div>
    </li>
  );
}

/** Chronological log of cross-team artifact deliveries and review/dispatch requests. */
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
      className={`${TW_SUB_CARD} space-y-3 p-3.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">
          {t('organization.collab.exchangeLogTitle', { count: visibleExchanges.length })}
        </h4>
        {isFiltered ? (
          <button
            type="button"
            data-testid="org-collab-clear-filter"
            onClick={onClearFilter}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
          >
            {t('organization.collab.clearEdgeFilter')}
          </button>
        ) : null}
      </div>

      <ul className="space-y-2">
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
