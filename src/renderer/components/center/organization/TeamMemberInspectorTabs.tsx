import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { MarkdownContent } from '../../common/MarkdownContent';
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, ExternalLinkIcon } from '../../icons/MonolineIcons';
import { OrganizationModelPill } from './OrganizationModelPill';
import type {
  TeamActiveTaskSummary,
  TeamMemberLiveActivity,
  TeamMemberLiveActivityStatus,
  TeamMemberOutgoingEntry,
  TeamMemberPromptEntry,
} from './organizationViewContracts';

export interface TeamMemberInspectorTabsProps {
  readonly member: TeamMemberLiveActivity;
  readonly currentTask: TeamActiveTaskSummary | null;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
  readonly onJumpToRecipient?: ((toTeamId: string | null, toProfileId: string | null) => void) | undefined;
}

type InspectorTabId = 'output' | 'prompt' | 'exchanges';

type MemberStatusLabelKey =
  | 'organization.folder.memberStatusWorking'
  | 'organization.folder.memberStatusQueued'
  | 'organization.folder.memberStatusCompleted'
  | 'organization.folder.memberStatusFailed'
  | 'organization.folder.memberStatusIdle';

const MEMBER_STATUS_META: Readonly<
  Record<
    TeamMemberLiveActivityStatus,
    { readonly labelKey: MemberStatusLabelKey; readonly badgeClass: string; readonly isWorking: boolean }
  >
> = {
  working: { labelKey: 'organization.folder.memberStatusWorking', badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]', isWorking: true },
  queued: { labelKey: 'organization.folder.memberStatusQueued', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]', isWorking: false },
  completed: { labelKey: 'organization.folder.memberStatusCompleted', badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]', isWorking: false },
  failed: { labelKey: 'organization.folder.memberStatusFailed', badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]', isWorking: false },
  idle: { labelKey: 'organization.folder.memberStatusIdle', badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]', isWorking: false },
};

const VERDICT_META = {
  ACCEPTED: { labelKey: 'organization.folder.verdictAccepted', badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]', boxClass: 'border-[var(--success)]/30 bg-[var(--success-soft)]/50' },
  REJECTED: { labelKey: 'organization.folder.verdictRejected', badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]', boxClass: 'border-[var(--error)]/30 bg-[var(--error-soft)]/50' },
  NEEDS_CHANGES: { labelKey: 'organization.folder.verdictNeedsChanges', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]', boxClass: 'border-[var(--warning)]/30 bg-[var(--warning-soft)]/50' },
} as const;

function VerdictSummaryBox({ outcome, rationale }: {
  readonly outcome: NonNullable<TeamMemberLiveActivity['verdictOutcome']>;
  readonly rationale: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const meta = VERDICT_META[outcome];
  const hasRationale = (rationale?.trim().length ?? 0) > 0;
  return (
    <div className={`rounded-xl border p-3 space-y-2 ${meta.boxClass}`}>
      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
        {t(meta.labelKey)}
      </span>
      {hasRationale && rationale !== null ? <MarkdownContent text={rationale} size="compact" /> : null}
    </div>
  );
}

function DeliverablePreviewBox({ deliverableText }: { readonly deliverableText: string }): ReactElement {
  const { t } = useTranslation();
  const [rawView, setRawView] = useState(false);
  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 space-y-2">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setRawView((prev) => !prev)}
          className="px-2.5 py-1 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] cursor-pointer transition-colors duration-150"
        >
          {t(rawView ? 'organization.folder.viewRendered' : 'organization.folder.viewRaw')}
        </button>
      </div>
      <div className="max-h-80 overflow-y-auto codex-scroll">
        {rawView ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">{deliverableText}</pre>
        ) : (
          <MarkdownContent text={deliverableText} size="compact" />
        )}
      </div>
    </div>
  );
}

function LiveStreamBox({ liveText }: { readonly liveText: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-[var(--success)]/35 bg-[var(--background)] p-3 space-y-2">
      <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--success)]">
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--success)]" />
        </span>
        <span>{t('organization.folder.liveStreamingLabel')}</span>
      </div>
      <div className="max-h-72 overflow-y-auto codex-scroll">
        <MarkdownContent text={liveText} size="compact" showTailCaret />
      </div>
    </div>
  );
}

function resolveMemberOutputContent(member: TeamMemberLiveActivity): {
  readonly liveText: string | null;
  readonly deliverableText: string | null;
  readonly hasOutput: boolean;
} {
  const rawLive = member.liveStreamText?.trim() ?? '';
  const liveText = member.status === 'working' && rawLive.length > 0 ? rawLive : null;
  const rawDeliverable = member.deliverableMarkdown?.trim() ?? '';
  const deliverableText = rawDeliverable.length > 0 ? rawDeliverable : null;
  const hasOutput = liveText !== null || member.verdictOutcome !== null || deliverableText !== null;
  return { liveText, deliverableText, hasOutput };
}

function InspectorOutputPane({ member }: { readonly member: TeamMemberLiveActivity }): ReactElement {
  const { t } = useTranslation();
  const { liveText, deliverableText, hasOutput } = resolveMemberOutputContent(member);
  const verdict = member.verdictOutcome;

  if (!hasOutput) {
    return (
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3.5 py-5 text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.folder.noOutputYet')}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {liveText !== null ? <LiveStreamBox liveText={liveText} /> : null}
      {verdict !== null ? <VerdictSummaryBox outcome={verdict} rationale={member.verdictRationale} /> : null}
      {deliverableText !== null ? <DeliverablePreviewBox deliverableText={deliverableText} /> : null}
    </div>
  );
}

function PromptEntryCard({ prompt, defaultExpanded }: { readonly prompt: TeamMemberPromptEntry; readonly defaultExpanded: boolean }): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultExpanded);
  const shortSha = prompt.sha256 !== null ? prompt.sha256.slice(0, 12) : null;

  return (
    <li className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.folder.fromSender', { sender: prompt.fromUnitLabel })}</span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)]">
            {t(prompt.kind === 'feedback' ? 'organization.collab.kindRequest' : 'organization.collab.kindDelivery')}
          </span>
          {prompt.verifiedReceipt && shortSha !== null ? (
            <span title={prompt.sha256 ?? undefined} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--success-soft)] font-mono text-[11px] font-medium text-[var(--success)] tabular-nums">
              <CheckIcon className="w-3 h-3" />
              <span>{t('organization.folder.verifiedPromptSha', { sha: shortSha })}</span>
            </span>
          ) : null}
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((prev) => !prev)} className="inline-flex items-center gap-1 p-1 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer">
          {open ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
        </button>
      </div>
      {prompt.summary.trim().length > 0 ? <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{prompt.summary}</p> : null}
      {open ? (
        <pre className="codex-scroll max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
          {prompt.fullPromptText}
        </pre>
      ) : null}
    </li>
  );
}

function InspectorPromptsPane({ prompts }: { readonly prompts: readonly TeamMemberPromptEntry[] }): ReactElement {
  const { t } = useTranslation();
  if (prompts.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3.5 py-5 text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.folder.noPromptsYet')}
      </div>
    );
  }
  return (
    <ul className="space-y-2 max-h-96 overflow-y-auto codex-scroll pr-0.5">
      {prompts.map((prompt, index) => (
        <PromptEntryCard key={prompt.id} prompt={prompt} defaultExpanded={index === 0} />
      ))}
    </ul>
  );
}

function InspectorExchangesPane({
  exchanges,
  onJumpToRecipient,
}: {
  readonly exchanges: readonly TeamMemberOutgoingEntry[];
  readonly onJumpToRecipient?: ((toTeamId: string | null, toProfileId: string | null) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (exchanges.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3.5 py-5 text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.folder.noExchangesYet')}
      </div>
    );
  }
  return (
    <ul className="space-y-2 max-h-96 overflow-y-auto codex-scroll pr-0.5">
      {exchanges.map((exchange) => {
        const isDelivery = exchange.kind === 'delivery';
        const kindBadge = isDelivery ? 'bg-[var(--link-soft)] text-[var(--link)]' : 'bg-[var(--warning-soft)] text-[var(--warning)]';
        return (
          <li key={exchange.id} className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${kindBadge}`}>
                  {t(isDelivery ? 'organization.collab.kindDelivery' : 'organization.collab.kindRequest')}
                </span>
                <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.folder.toRecipient', { recipient: exchange.toUnitLabel })}</span>
              </div>
              {onJumpToRecipient !== undefined && exchange.toTeamId !== null ? (
                <button type="button" onClick={() => onJumpToRecipient(exchange.toTeamId, exchange.toProfileId)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] cursor-pointer transition-colors duration-150">
                  <span>{t('organization.collab.jumpToMember')}</span>
                  <ArrowRightIcon className="w-3 h-3" />
                </button>
              ) : null}
            </div>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{exchange.summary}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Right-side activity, prompt receipt, and outgoing handoff inspector for the selected folder agent. */
export function TeamMemberInspectorTabs({
  member,
  currentTask,
  onOpenRunInWorkbench,
  onJumpToRecipient,
}: TeamMemberInspectorTabsProps): ReactElement {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<InspectorTabId>('output');
  const statusMeta = MEMBER_STATUS_META[member.status];

  const tabs: readonly { readonly id: InspectorTabId; readonly label: string; readonly count: number | null }[] = [
    { id: 'output', label: t('organization.folder.tabOutput'), count: null },
    { id: 'prompt', label: t('organization.folder.tabPrompt'), count: member.receivedPrompts.length },
    { id: 'exchanges', label: t('organization.folder.tabExchanges'), count: member.outgoingExchanges.length },
  ];

  return (
    <section className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/65 p-3.5 space-y-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h4 className="text-sm font-semibold text-[var(--foreground)] truncate">{member.displayName}</h4>
          {member.rosterHandle !== null ? <span className="font-mono text-[11px] text-[var(--muted-foreground)]">@{member.rosterHandle}</span> : null}
          <OrganizationModelPill badge={member.modelBadge} />
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${statusMeta.badgeClass}`}>
            {statusMeta.isWorking ? <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" /> : null}
            <span>{t(statusMeta.labelKey)}</span>
          </span>
        </div>
        {currentTask !== null && onOpenRunInWorkbench !== undefined ? (
          <button type="button" onClick={() => onOpenRunInWorkbench(currentTask.dagRunId, member.profileId)} className={TW_BTN_SECONDARY}>
            <ExternalLinkIcon className="w-3.5 h-3.5" />
            <span>{t('organization.folder.openInWorkbench')}</span>
          </button>
        ) : null}
      </div>

      <div role="tablist" className="flex flex-wrap items-center gap-1.5 border-b border-[var(--card-border)] pb-2">
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          const tabStyle = selected
            ? 'bg-[var(--foreground)] text-[var(--background)]'
            : 'border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)]';
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={selected} onClick={() => setActiveTab(tab.id)} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors duration-150 ${tabStyle}`}>
              <span>{tab.label}</span>
              {tab.count !== null ? <span className="font-mono tabular-nums opacity-80">{String(tab.count)}</span> : null}
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {activeTab === 'output' ? <InspectorOutputPane member={member} /> : null}
        {activeTab === 'prompt' ? <InspectorPromptsPane prompts={member.receivedPrompts} /> : null}
        {activeTab === 'exchanges' ? <InspectorExchangesPane exchanges={member.outgoingExchanges} onJumpToRecipient={onJumpToRecipient} /> : null}
      </div>
    </section>
  );
}
