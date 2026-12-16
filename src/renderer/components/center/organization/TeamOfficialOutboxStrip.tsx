import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FolderOpenIcon,
} from '../../icons/MonolineIcons';
import {
  OfficialPacketKindBadge,
  PacketStructuredDetails,
} from './OrganizationExchangeDrawer';
import type {
  TeamOfficialExecutiveReportView,
  TeamOfficialOutboxView,
  TeamOfficialPeerPacketView,
} from './organizationViewContracts';

export interface TeamOfficialOutboxStripProps {
  readonly teamName: string;
  readonly officialOutbox: TeamOfficialOutboxView | undefined;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null) => void)
    | undefined;
}

type OutboxTabId = 'executive' | 'peers';

function formatPacketTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--';
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizeCollapsedBody(bodyMarkdown: string, summary: string): string | null {
  const clean = bodyMarkdown.replace(/[#*`]/g, '').replace(/\s+/g, ' ').trim();
  if (clean.length === 0 || clean === summary.trim()) return null;
  return clean.length > 140 ? `${clean.slice(0, 140).trimEnd()}…` : clean;
}

function ExecutiveReportPane({
  report,
}: {
  readonly report: TeamOfficialExecutiveReportView | null;
}): ReactElement {
  const { t } = useTranslation();
  const [bodyExpanded, setBodyExpanded] = useState(false);

  if (report === null) {
    return (
      <p className="py-2 text-xs text-[var(--muted-foreground)]">
        {t('organization.outbox.emptyExecutive')}
      </p>
    );
  }

  const hasBody = report.bodyMarkdown.trim().length > 0;
  return (
    <div
      data-testid="org-outbox-executive-panel"
      className="rounded-2xl bg-[var(--secondary)]/35 px-4 py-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <OfficialPacketKindBadge packetKind="EXECUTIVE_REPORT" kind="delivery" />
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {report.seq !== null ? `#${String(report.seq)} · ` : ''}
            {formatPacketTime(report.createdAtMs)}
          </span>
        </div>
        {hasBody ? (
          <button
            type="button"
            data-testid="org-outbox-executive-toggle"
            aria-expanded={bodyExpanded}
            onClick={() => setBodyExpanded((prev) => !prev)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--background)]/80 hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {bodyExpanded ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
            <span>{t(bodyExpanded ? 'organization.outbox.collapseBody' : 'organization.outbox.expandBody')}</span>
          </button>
        ) : null}
      </div>

      <p className="text-xs font-semibold text-[var(--foreground)] leading-relaxed">
        {report.summary}
      </p>

      <PacketStructuredDetails
        decisionRequest={report.decisionRequest}
        riskAndStatus={report.riskAndStatus}
        bodyMarkdown={bodyExpanded ? report.bodyMarkdown : null}
      />
    </div>
  );
}

function PeerPacketRow({
  packet,
  onJumpToRecipient,
}: {
  readonly packet: TeamOfficialPeerPacketView;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null) => void)
    | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [bodyExpanded, setBodyExpanded] = useState(false);
  const hasBody = packet.bodyMarkdown.trim().length > 0;
  const preview = bodyExpanded ? null : summarizeCollapsedBody(packet.bodyMarkdown, packet.summary);
  const exchangeKind = packet.packetKind === 'PEER_REJECTION' ? 'request' : 'delivery';
  const directionKey =
    packet.direction === 'OUTGOING'
      ? 'organization.outbox.directionOutgoing'
      : 'organization.outbox.directionIncoming';

  return (
    <li
      data-testid={`org-outbox-peer-${packet.packetId}`}
      className="rounded-2xl bg-[var(--secondary)]/35 px-4 py-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <OfficialPacketKindBadge packetKind={packet.packetKind} kind={exchangeKind} />
          <span className="px-2 py-0.5 rounded-lg bg-[var(--background)]/85 text-[11px] font-medium text-[var(--foreground)]">
            {t(directionKey, { team: packet.peerTeamName })}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {packet.seq !== null ? `#${String(packet.seq)} · ` : ''}
            {formatPacketTime(packet.createdAtMs)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasBody ? (
            <button
              type="button"
              data-testid={`org-outbox-peer-toggle-${packet.packetId}`}
              aria-expanded={bodyExpanded}
              onClick={() => setBodyExpanded((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--background)]/80 hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              {bodyExpanded ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
              <span>{t(bodyExpanded ? 'organization.outbox.collapseBody' : 'organization.outbox.expandBody')}</span>
            </button>
          ) : null}
          {packet.peerTeamId !== null && onJumpToRecipient !== undefined ? (
            <button
              type="button"
              data-testid={`org-outbox-jump-${packet.packetId}`}
              onClick={() => onJumpToRecipient(packet.peerTeamId, null)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <FolderOpenIcon className="w-3 h-3" />
              <span>{t('organization.outbox.jumpToPeerTeam')}</span>
              <ArrowRightIcon className="w-3 h-3" />
            </button>
          ) : null}
        </div>
      </div>

      <p className="text-xs font-medium text-[var(--foreground)] leading-relaxed">
        {packet.summary}
      </p>

      {preview !== null ? (
        <p className="text-[11px] text-[var(--muted-foreground)] truncate">{preview}</p>
      ) : null}

      <PacketStructuredDetails
        acceptanceCriteria={packet.acceptanceCriteria}
        worktreeSnapshotOid={packet.worktreeSnapshotOid}
        bodyMarkdown={bodyExpanded ? packet.bodyMarkdown : null}
      />
    </li>
  );
}

/** Borderless official team outbox separating CEO executive reports from peer handoff/rejection packets. */
export function TeamOfficialOutboxStrip({
  teamName,
  officialOutbox,
  onJumpToRecipient,
}: TeamOfficialOutboxStripProps): ReactElement | null {
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState<OutboxTabId>('executive');

  const executiveReport = officialOutbox?.executiveReport ?? null;
  const peerPackets = officialOutbox?.peerPackets ?? [];
  if (executiveReport === null && peerPackets.length === 0) return null;

  const activeTab: OutboxTabId =
    selectedTab === 'executive' && executiveReport === null && peerPackets.length > 0
      ? 'peers'
      : selectedTab === 'peers' && peerPackets.length === 0 && executiveReport !== null
        ? 'executive'
        : selectedTab;

  const tabs: readonly { readonly id: OutboxTabId; readonly label: string; readonly count: number; readonly testId: string }[] = [
    { id: 'executive', label: t('organization.outbox.tabExecutive'), count: executiveReport !== null ? 1 : 0, testId: 'org-outbox-tab-executive' },
    { id: 'peers', label: t('organization.outbox.tabPeers'), count: peerPackets.length, testId: 'org-outbox-tab-peers' },
  ];

  return (
    <section
      aria-label={`${teamName} ${t('organization.outbox.sectionTitle')}`}
      data-testid="org-team-official-outbox"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">
          {t('organization.outbox.sectionTitle')}
        </span>
        <div role="tablist" aria-label={t('organization.outbox.sectionTitle')} className="inline-flex items-center p-0.5 rounded-xl bg-[var(--secondary)]/80">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            const tabCls = selected
              ? 'bg-[var(--background)] text-[var(--foreground)] font-semibold shadow-xs'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium';
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-testid={tab.testId}
                aria-selected={selected}
                onClick={() => setSelectedTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors duration-150 cursor-pointer ${tabCls} ${TW_FOCUS_RING}`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">{String(tab.count)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel">
        {activeTab === 'executive' ? (
          <ExecutiveReportPane report={executiveReport} />
        ) : peerPackets.length === 0 ? (
          <p data-testid="org-outbox-peers-panel" className="py-2 text-xs text-[var(--muted-foreground)]">
            {t('organization.outbox.emptyPeers')}
          </p>
        ) : (
          <ul data-testid="org-outbox-peers-panel" className="space-y-2">
            {peerPackets.map((packet) => (
              <PeerPacketRow
                key={packet.packetId}
                packet={packet}
                onJumpToRecipient={onJumpToRecipient}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
