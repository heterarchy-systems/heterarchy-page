import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { MarkdownContent } from '../../common/MarkdownContent';
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FolderOpenIcon,
} from '../../icons/MonolineIcons';
import type {
  CollaborationDirectedEdge,
  CollaborationExchangeKind,
  CollaborationExchangeRecord,
  CollaborationUnitNode,
  OfficialExternalPacketKind,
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

export interface OfficialPacketKindBadgeProps {
  readonly packetKind?: OfficialExternalPacketKind | undefined;
  readonly kind: CollaborationExchangeKind;
  readonly compact?: boolean | undefined;
}

export interface PacketStructuredDetailsProps {
  readonly bodyMarkdown?: string | null | undefined;
  readonly fallbackPreview?: string | null | undefined;
  readonly decisionRequest?: string | null | undefined;
  readonly riskAndStatus?: string | null | undefined;
  readonly acceptanceCriteria?: readonly string[] | undefined;
  readonly worktreeSnapshotOid?: string | null | undefined;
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
  verdict: {
    labelKey: 'organization.collab.kindVerdict',
    className: 'bg-[var(--full-access-purple-soft)] text-[var(--full-access-purple)]',
  },
} as const satisfies Record<
  CollaborationExchangeKind,
  { readonly labelKey: string; readonly className: string }
>;

const PACKET_KIND_BADGE_STYLES = {
  CEO_DISPATCH: {
    labelKey: 'organization.collab.packetCeoDispatch',
    shortKey: 'organization.collab.packetShortCeoDispatch',
    className: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  },
  EXECUTIVE_REPORT: {
    labelKey: 'organization.collab.packetExecutiveReport',
    shortKey: 'organization.collab.packetShortExecutiveReport',
    className: 'bg-[var(--success-soft)] text-[var(--success)]',
  },
  PEER_HANDOFF: {
    labelKey: 'organization.collab.packetPeerHandoff',
    shortKey: 'organization.collab.packetShortPeerHandoff',
    className: 'bg-[var(--link-soft)] text-[var(--link)]',
  },
  PEER_REJECTION: {
    labelKey: 'organization.collab.packetPeerRejection',
    shortKey: 'organization.collab.packetShortPeerRejection',
    className: 'bg-[var(--error-soft)] text-[var(--error)]',
  },
  CEO_ARBITRATION: {
    labelKey: 'organization.collab.packetCeoArbitration',
    shortKey: 'organization.collab.packetShortCeoArbitration',
    className: 'bg-[var(--full-access-purple-soft)] text-[var(--full-access-purple)]',
  },
} as const satisfies Record<
  OfficialExternalPacketKind,
  { readonly labelKey: string; readonly shortKey: string; readonly className: string }
>;

/** Semantic pill badge distinguishing official 2-tier packets from fallback exchange kinds. */
export function OfficialPacketKindBadge({
  packetKind,
  kind,
  compact = false,
}: OfficialPacketKindBadgeProps): ReactElement {
  const { t } = useTranslation();
  if (packetKind !== undefined) {
    const meta = PACKET_KIND_BADGE_STYLES[packetKind];
    if (compact) {
      return <span className="font-sans font-semibold">{t(meta.shortKey)}</span>;
    }
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${meta.className}`}
      >
        {t(meta.labelKey)}
      </span>
    );
  }
  const fallback = KIND_BADGE_STYLES[kind];
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${fallback.className}`}
    >
      {t(fallback.labelKey)}
    </span>
  );
}

function PacketCriteriaRow({
  criteria,
  worktreeSnapshotOid,
}: {
  readonly criteria: readonly string[];
  readonly worktreeSnapshotOid: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (criteria.length === 0 && worktreeSnapshotOid.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {worktreeSnapshotOid.length > 0 ? (
        <span
          title={worktreeSnapshotOid}
          className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--background)]/85 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums"
        >
          {t('organization.collab.worktreeSnapshotLabel', { oid: worktreeSnapshotOid.slice(0, 8) })}
        </span>
      ) : null}
      {criteria.map((criterion, idx) => (
        <span
          key={`${criterion}-${String(idx)}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--background)]/85 text-[11px] text-[var(--foreground)]"
        >
          <CheckIcon className="w-3 h-3 shrink-0 text-[var(--success)]" />
          <span>{criterion}</span>
        </span>
      ))}
    </div>
  );
}

function PacketBodyContent({
  markdown,
  fallback,
}: {
  readonly markdown: string;
  readonly fallback: string;
}): ReactElement | null {
  if (markdown.length > 0) {
    return (
      <div className="max-h-64 overflow-y-auto codex-scroll">
        <MarkdownContent text={markdown} size="compact" />
      </div>
    );
  }
  if (fallback.length === 0) return null;
  return (
    <p className="text-xs leading-relaxed text-[var(--muted-foreground)] whitespace-pre-wrap">
      {fallback}
    </p>
  );
}

function trimField(value: string | null | undefined): string {
  return value === undefined || value === null ? '' : value.trim();
}

/** Borderless expandable inspection view for official executive reports and peer handoff specs. */
export function PacketStructuredDetails({
  bodyMarkdown,
  fallbackPreview,
  decisionRequest,
  riskAndStatus,
  acceptanceCriteria,
  worktreeSnapshotOid,
}: PacketStructuredDetailsProps): ReactElement | null {
  const { t } = useTranslation();
  const trimmedDecision = trimField(decisionRequest);
  const trimmedRisk = trimField(riskAndStatus);
  const trimmedMarkdown = trimField(bodyMarkdown);
  const trimmedFallback = trimField(fallbackPreview);
  const criteria = acceptanceCriteria ?? [];
  const trimmedOid = trimField(worktreeSnapshotOid);

  const hasContent =
    trimmedDecision.length > 0 ||
    trimmedRisk.length > 0 ||
    criteria.length > 0 ||
    trimmedOid.length > 0 ||
    trimmedMarkdown.length > 0 ||
    trimmedFallback.length > 0;

  if (!hasContent) return null;

  return (
    <div className="mt-2 rounded-2xl bg-[var(--secondary)]/35 px-3.5 py-3 space-y-2.5">
      {trimmedDecision.length > 0 ? (
        <div className="rounded-xl bg-[var(--warning-soft)]/70 px-3 py-2 space-y-0.5 text-xs">
          <div className="font-semibold text-[var(--warning)]">
            {t('organization.collab.decisionRequestLabel')}
          </div>
          <p className="text-[var(--foreground)] leading-relaxed whitespace-pre-wrap">
            {trimmedDecision}
          </p>
        </div>
      ) : null}

      {trimmedRisk.length > 0 ? (
        <div className="rounded-xl bg-[var(--background)]/80 px-3 py-2 space-y-0.5 text-xs">
          <div className="font-semibold text-[var(--muted-foreground)]">
            {t('organization.collab.riskAndStatusLabel')}
          </div>
          <p className="text-[var(--foreground)] leading-relaxed whitespace-pre-wrap">
            {trimmedRisk}
          </p>
        </div>
      ) : null}

      <PacketCriteriaRow criteria={criteria} worktreeSnapshotOid={trimmedOid} />
      <PacketBodyContent markdown={trimmedMarkdown} fallback={trimmedFallback} />
    </div>
  );
}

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
    if (matchedEdge !== undefined && matchedEdge.exchanges.length > 0) {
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

function hasInspectablePacketDetail(exchange: CollaborationExchangeRecord): boolean {
  const hasFullPrompt = exchange.fullPromptText.trim().length > 0;
  const trimmedPreview = exchange.promptPreview.trim();
  const hasDistinctPreview = trimmedPreview.length > 0 && trimmedPreview !== exchange.summary;
  const hasMarkdown = (exchange.bodyMarkdown?.trim().length ?? 0) > 0;
  const hasDecision = (exchange.decisionRequest?.trim().length ?? 0) > 0;
  const hasRisk = (exchange.riskAndStatus?.trim().length ?? 0) > 0;
  const hasCriteria = (exchange.acceptanceCriteria?.length ?? 0) > 0;
  const hasOid = (exchange.worktreeSnapshotOid?.trim().length ?? 0) > 0;
  return hasFullPrompt || hasDistinctPreview || hasMarkdown || hasDecision || hasRisk || hasCriteria || hasOid;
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
  const targetTeamId = exchange.toTeamId;
  const fullPromptBody =
    exchange.fullPromptText.trim().length > 0
      ? exchange.fullPromptText.trim()
      : exchange.promptPreview.trim();
  const fallbackBody = fullPromptBody.length > 0 ? fullPromptBody : null;
  const inspectable = hasInspectablePacketDetail(exchange);

  return (
    <li
      data-testid={`org-collab-exchange-${exchange.id}`}
      className="px-3 py-1.5 rounded-xl hover:bg-[var(--secondary)]/45 transition-colors duration-150"
    >
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <OfficialPacketKindBadge packetKind={exchange.packetKind} kind={exchange.kind} />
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
            disabled={!inspectable}
            aria-expanded={inspectable ? expanded : undefined}
            title={exchange.summary}
            onClick={() => setExpanded((prev) => !prev)}
            className={`min-w-0 flex-1 text-left text-xs text-[var(--muted-foreground)] truncate ${
              inspectable ? 'cursor-pointer hover:text-[var(--foreground)]' : 'cursor-default'
            }`}
          >
            {exchange.summary}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {exchange.sha256 !== null ? (
            <span
              title={t('organization.folder.verifiedPromptSha', { sha: exchange.sha256.slice(0, 12) })}
              className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[var(--success-soft)] font-mono text-[11px] font-medium tabular-nums text-[var(--success)]"
            >
              <CheckIcon className="w-2.5 h-2.5" />
              <span>{exchange.sha256.slice(0, 8)}</span>
            </span>
          ) : null}
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {exchange.seq !== null ? `#${String(exchange.seq)} · ` : ''}
            {formatExchangeTime(exchange.timestampMs)}
          </span>
          {inspectable ? (
            <button
              type="button"
              data-testid={`org-collab-inspect-${exchange.id}`}
              aria-expanded={expanded}
              aria-label={t(expanded ? 'organization.collab.hidePacket' : 'organization.collab.inspectPacket')}
              onClick={() => setExpanded((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--foreground)] bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              {expanded ? <ChevronDownIcon className="w-3 h-3" /> : <ChevronRightIcon className="w-3 h-3" />}
              <span>{expanded ? '접기' : '프롬프트/전문 보기'}</span>
            </button>
          ) : null}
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

      {expanded && inspectable ? (
        <PacketStructuredDetails
          bodyMarkdown={exchange.bodyMarkdown}
          fallbackPreview={fallbackBody}
          decisionRequest={exchange.decisionRequest}
          riskAndStatus={exchange.riskAndStatus}
          acceptanceCriteria={exchange.acceptanceCriteria}
          worktreeSnapshotOid={exchange.worktreeSnapshotOid}
        />
      ) : null}
    </li>
  );
}

/** Flat hairline-divided chronological log of cross-team official packets and exchanges. */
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
      className="pt-2 space-y-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h4 className="text-xs font-medium text-[var(--muted-foreground)]">
          {t('organization.collab.exchangeLogTitle', { count: visibleExchanges.length })}
        </h4>
        {isFiltered ? (
          <button
            type="button"
            data-testid="org-collab-clear-filter"
            onClick={onClearFilter}
            className={`px-2 py-0.5 rounded-lg text-xs font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {t('organization.collab.clearEdgeFilter')}
          </button>
        ) : null}
      </div>

      <ul className="max-h-80 overflow-y-auto codex-scroll space-y-0.5">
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
