import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TEAM_SIZE_MIN } from '../../../api/nativeOrganizationWire';
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, UserMinusIcon } from '../../icons/MonolineIcons';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { MarkdownContent } from '../../common/MarkdownContent';
import { OrganizationModelPill } from './OrganizationModelPill';
import type {
  TeamActiveTaskSummary,
  TeamMemberLiveActivity,
  TeamMemberLiveActivityStatus,
  TeamMemberOutgoingEntry,
  TeamMemberPromptEntry,
} from './organizationViewContracts';

export interface TeamMemberInspectorTabsProps {
  readonly teamName: string;
  readonly memberCount?: number | undefined;
  readonly member: TeamMemberLiveActivity;
  readonly currentTask: TeamActiveTaskSummary | null;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onRemoveMember: (participationId: string) => void;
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

const MEMBER_STATUS_META: Readonly<Record<TeamMemberLiveActivityStatus, { readonly labelKey: MemberStatusLabelKey; readonly badgeClass: string; readonly isWorking: boolean }>> = {
  working: { labelKey: 'organization.folder.memberStatusWorking', badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]', isWorking: true },
  queued: { labelKey: 'organization.folder.memberStatusQueued', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]', isWorking: false },
  completed: { labelKey: 'organization.folder.memberStatusCompleted', badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]', isWorking: false },
  failed: { labelKey: 'organization.folder.memberStatusFailed', badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]', isWorking: false },
  idle: { labelKey: 'organization.folder.memberStatusIdle', badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]', isWorking: false },
};

const VERDICT_META = {
  ACCEPTED: { labelKey: 'organization.folder.verdictAccepted', badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]', surfaceClass: 'bg-[var(--success-soft)]/55' },
  REJECTED: { labelKey: 'organization.folder.verdictRejected', badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]', surfaceClass: 'bg-[var(--error-soft)]/55' },
  NEEDS_CHANGES: { labelKey: 'organization.folder.verdictNeedsChanges', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]', surfaceClass: 'bg-[var(--warning-soft)]/55' },
} as const;

function VerdictSummaryBand({ outcome, rationale }: { readonly outcome: NonNullable<TeamMemberLiveActivity['verdictOutcome']>; readonly rationale: string | null }): ReactElement {
  const { t } = useTranslation();
  const meta = VERDICT_META[outcome];
  const hasRationale = (rationale?.trim().length ?? 0) > 0;
  return (
    <div className={`px-3.5 py-2.5 rounded-xl space-y-1.5 ${meta.surfaceClass}`}>
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.badgeClass}`}>{t(meta.labelKey)}</span>
      {hasRationale && rationale !== null ? <MarkdownContent text={rationale} size="compact" /> : null}
    </div>
  );
}

function DeliverableFlatPane({ deliverableText }: { readonly deliverableText: string }): ReactElement {
  const { t } = useTranslation();
  const [rawView, setRawView] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-end">
        <button type="button" onClick={() => setRawView((prev) => !prev)} className={`px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}>
          {t(rawView ? 'organization.folder.viewRendered' : 'organization.folder.viewRaw')}
        </button>
      </div>
      <div className="w-full max-h-[34rem] overflow-y-auto codex-scroll">
        {rawView ? (
          <pre className="w-full p-3 rounded-lg bg-[var(--sidebar)] whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">{deliverableText}</pre>
        ) : (
          <MarkdownContent text={deliverableText} size="compact" className="w-full" />
        )}
      </div>
    </div>
  );
}

function LiveStreamBand({ liveText }: { readonly liveText: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="p-3.5 rounded-2xl bg-[var(--secondary)]/25 space-y-2">
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--success)]">
        <span className="relative flex w-2 h-2" aria-hidden="true">
          <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
          <span className="relative inline-flex w-2 h-2 rounded-full bg-[var(--success)]" />
        </span>
        <span>{t('organization.folder.liveStreamingLabel')}</span>
      </div>
      <div className="w-full max-h-96 overflow-y-auto codex-scroll">
        <MarkdownContent text={liveText} size="compact" className="w-full" showTailCaret />
      </div>
    </div>
  );
}

function resolveMemberOutputContent(member: TeamMemberLiveActivity) {
  const rawLive = member.liveStreamText?.trim() ?? '';
  const liveText = member.status === 'working' && rawLive.length > 0 ? rawLive : null;
  const rawDeliverable = member.deliverableMarkdown?.trim() ?? '';
  const deliverableText = rawDeliverable.length > 0 ? rawDeliverable : null;
  return { liveText, deliverableText, hasOutput: liveText !== null || member.verdictOutcome !== null || deliverableText !== null };
}

function InspectorOutputPane({ member }: { readonly member: TeamMemberLiveActivity }): ReactElement {
  const { t } = useTranslation();
  const { liveText, deliverableText, hasOutput } = resolveMemberOutputContent(member);
  if (!hasOutput) {
    return <p className="w-full py-4 text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.folder.noOutputYet')}</p>;
  }
  return (
    <div className="space-y-4">
      {liveText !== null ? <LiveStreamBand liveText={liveText} /> : null}
      {member.verdictOutcome !== null ? <VerdictSummaryBand outcome={member.verdictOutcome} rationale={member.verdictRationale} /> : null}
      {deliverableText !== null ? <DeliverableFlatPane deliverableText={deliverableText} /> : null}
    </div>
  );
}

function PromptEntryRow({ prompt, defaultExpanded }: { readonly prompt: TeamMemberPromptEntry; readonly defaultExpanded: boolean }): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultExpanded);
  const shortSha = prompt.sha256 !== null ? prompt.sha256.slice(0, 12) : null;
  return (
    <li className="py-3 first:pt-0 last:pb-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.folder.fromSender', { sender: prompt.fromUnitLabel })}</span>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)]">{t(prompt.kind === 'feedback' ? 'organization.collab.kindRequest' : 'organization.collab.kindDelivery')}</span>
          {prompt.verifiedReceipt && shortSha !== null ? (
            <span title={prompt.sha256 ?? undefined} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--success-soft)] font-mono text-[11px] font-medium text-[var(--success)] tabular-nums">
              <CheckIcon className="w-3 h-3" />
              <span>{t('organization.folder.verifiedPromptSha', { sha: shortSha })}</span>
            </span>
          ) : null}
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((prev) => !prev)} className={`inline-flex items-center p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer ${TW_FOCUS_RING}`}>
          {open ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
        </button>
      </div>
      {prompt.summary.trim().length > 0 ? <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{prompt.summary}</p> : null}
      {open ? <pre className="codex-scroll max-h-64 overflow-y-auto p-3 rounded-lg bg-[var(--sidebar)] whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[var(--foreground)]">{prompt.fullPromptText}</pre> : null}
    </li>
  );
}

function InspectorPromptsPane({ prompts }: { readonly prompts: readonly TeamMemberPromptEntry[] }): ReactElement {
  const { t } = useTranslation();
  if (prompts.length === 0) return <p className="py-4 text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.folder.noPromptsYet')}</p>;
  return (
    <ul className="max-h-96 overflow-y-auto codex-scroll space-y-3">
      {prompts.map((prompt, index) => <PromptEntryRow key={prompt.id} prompt={prompt} defaultExpanded={index === 0} />)}
    </ul>
  );
}

function InspectorExchangesPane({ exchanges, onJumpToRecipient }: {
  readonly exchanges: readonly TeamMemberOutgoingEntry[];
  readonly onJumpToRecipient?: ((toTeamId: string | null, toProfileId: string | null) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (exchanges.length === 0) return <p className="py-4 text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.folder.noExchangesYet')}</p>;
  return (
    <ul className="max-h-96 overflow-y-auto codex-scroll space-y-2.5">
      {exchanges.map((exchange) => {
        const isDelivery = exchange.kind === 'delivery';
        const kindBadge = isDelivery ? 'bg-[var(--link-soft)] text-[var(--link)]' : 'bg-[var(--warning-soft)] text-[var(--warning)]';
        return (
          <li key={exchange.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold ${kindBadge}`}>{t(isDelivery ? 'organization.collab.kindDelivery' : 'organization.collab.kindRequest')}</span>
                <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.folder.toRecipient', { recipient: exchange.toUnitLabel })}</span>
              </div>
              {onJumpToRecipient !== undefined && exchange.toTeamId !== null ? (
                <button type="button" onClick={() => onJumpToRecipient(exchange.toTeamId, exchange.toProfileId)} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}>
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

function MemberIdentityMeta({ member }: { readonly member: TeamMemberLiveActivity }): ReactElement {
  const { t } = useTranslation();
  const statusMeta = MEMBER_STATUS_META[member.status];
  return (
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      <h4 className="text-sm font-semibold text-[var(--foreground)] truncate">{member.displayName}</h4>
      {member.rosterHandle !== null ? <span className="font-mono text-[11px] text-[var(--muted-foreground)]">@{member.rosterHandle}</span> : null}
      {member.isLeader ? <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]">{t('organization.team.leaderBadge')}</span> : null}
      {member.role !== null && member.role.trim().length > 0 ? <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">{member.role}</span> : null}
      <OrganizationModelPill badge={member.modelBadge} />
      {member.personaSkillId !== null ? (
        <span data-testid={`org-team-member-persona-${member.participationId}`} className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)]">{member.personaSkillId}</span>
      ) : null}
      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${statusMeta.badgeClass}`}>
        {statusMeta.isWorking ? <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" /> : null}
        <span>{t(statusMeta.labelKey)}</span>
      </span>
    </div>
  );
}

/** Flat hairline-divided activity, prompt receipt, and outgoing handoff inspector for the active agent. */
export function TeamMemberInspectorTabs({
  teamName, memberCount, member, editable, busy, onRemoveMember, onJumpToRecipient,
}: TeamMemberInspectorTabsProps): ReactElement {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<InspectorTabId>('output');
  const minMembersLocked = memberCount !== undefined && memberCount <= TEAM_SIZE_MIN;
  const removeDisabledReason = minMembersLocked
    ? t('organization.team.removeMinMembersHint', { min: TEAM_SIZE_MIN })
    : undefined;
  const tabs: readonly { readonly id: InspectorTabId; readonly label: string; readonly count: number | null }[] = [
    { id: 'output', label: t('organization.folder.tabOutput'), count: null },
    { id: 'prompt', label: t('organization.folder.tabPrompt'), count: member.receivedPrompts.length },
    { id: 'exchanges', label: t('organization.folder.tabExchanges'), count: member.outgoingExchanges.length },
  ];

  return (
    <section className="flex flex-col min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl bg-[var(--secondary)]/30">
        <MemberIdentityMeta member={member} />
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div role="tablist" className="inline-flex items-center p-0.5 rounded-xl bg-[var(--secondary)]/80">
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              const tabCls = selected ? 'bg-[var(--background)] text-[var(--foreground)] font-semibold shadow-xs' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium';
              return (
                <button key={tab.id} type="button" role="tab" aria-selected={selected} onClick={() => setActiveTab(tab.id)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors duration-150 cursor-pointer ${tabCls} ${TW_FOCUS_RING}`}>
                  <span>{tab.label}</span>
                  {tab.count !== null ? <span className="font-mono tabular-nums opacity-75">{String(tab.count)}</span> : null}
                </button>
              );
            })}
          </div>
          {editable ? (
            <button
              type="button"
              data-testid={`org-request-remove-member-${member.participationId}`}
              disabled={busy || minMembersLocked}
              title={removeDisabledReason}
              aria-label={t('organization.team.removeAria', { member: member.displayName, team: teamName })}
              onClick={() => onRemoveMember(member.participationId)}
              className={`ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[var(--muted-foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <UserMinusIcon className="w-3.5 h-3.5" />
              <span>{t('organization.team.remove')}</span>
            </button>
          ) : null}
        </div>
      </div>
      <div role="tabpanel" className="px-1 py-1 min-w-0">
        {activeTab === 'output' ? <InspectorOutputPane member={member} /> : null}
        {activeTab === 'prompt' ? <InspectorPromptsPane prompts={member.receivedPrompts} /> : null}
        {activeTab === 'exchanges' ? <InspectorExchangesPane exchanges={member.outgoingExchanges} onJumpToRecipient={onJumpToRecipient} /> : null}
      </div>
    </section>
  );
}
