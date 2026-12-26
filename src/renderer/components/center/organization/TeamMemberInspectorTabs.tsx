import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TEAM_SIZE_MIN } from '../../../api/nativeOrganizationWire';
import type { SnapshotStreamClient } from '../../../stores/streamBufferStore';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { McpConnectionProofStrip } from '../../common/McpConnectionProofStrip';
import { useSnapshotConsoleStream } from '../../common/useSnapshotConsoleStream';
import { UserMinusIcon } from '../../icons/MonolineIcons';
import { OrganizationModelPill } from './OrganizationModelPill';
import {
  InspectorActivityPane,
  InspectorExchangesPane,
  InspectorOutputPane,
  InspectorPromptsPane,
  type InspectorTabId,
} from './TeamMemberInspectorPanes';
import type {
  TeamActiveTaskSummary,
  TeamMemberLiveActivity,
  TeamMemberLiveActivityStatus,
} from './organizationViewContracts';

export type { InspectorTabId };

export interface TeamMemberInspectorTabsProps {
  readonly teamName: string;
  readonly memberCount?: number | undefined;
  readonly member: TeamMemberLiveActivity;
  readonly currentTask: TeamActiveTaskSummary | null;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly initialTab?: InspectorTabId | undefined;
  readonly focusTabNonce?: number | undefined;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onRemoveMember: (participationId: string) => void;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null, initialTab?: InspectorTabId) => void)
    | undefined;
}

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
  working: {
    labelKey: 'organization.folder.memberStatusWorking',
    badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    isWorking: true,
  },
  queued: {
    labelKey: 'organization.folder.memberStatusQueued',
    badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    isWorking: false,
  },
  completed: {
    labelKey: 'organization.folder.memberStatusCompleted',
    badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]',
    isWorking: false,
  },
  failed: {
    labelKey: 'organization.folder.memberStatusFailed',
    badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    isWorking: false,
  },
  idle: {
    labelKey: 'organization.folder.memberStatusIdle',
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    isWorking: false,
  },
};

function MemberIdentityMeta({ member }: { readonly member: TeamMemberLiveActivity }): ReactElement {
  const { t } = useTranslation();
  const statusMeta = MEMBER_STATUS_META[member.status];
  return (
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      <h4 className="text-sm font-semibold text-[var(--foreground)] truncate">{member.displayName}</h4>
      {member.rosterHandle !== null ? (
        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">@{member.rosterHandle}</span>
      ) : null}
      {member.isLeader ? (
        <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]">
          {t('organization.team.leaderBadge')}
        </span>
      ) : null}
      {member.role !== null && member.role.trim().length > 0 ? (
        <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
          {member.role}
        </span>
      ) : null}
      <OrganizationModelPill badge={member.modelBadge} />
      {member.personaSkillId !== null ? (
        <span
          data-testid={`org-team-member-persona-${member.participationId}`}
          className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)]"
        >
          {member.personaSkillId}
        </span>
      ) : null}
      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${statusMeta.badgeClass}`}>
        {statusMeta.isWorking ? <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" /> : null}
        <span>{t(statusMeta.labelKey)}</span>
      </span>
    </div>
  );
}

/** Flat hairline-divided activity console, deliverable, prompt receipt, and outgoing handoff inspector. */
export function TeamMemberInspectorTabs({
  teamName,
  memberCount,
  member,
  streamClient,
  initialTab,
  focusTabNonce = 0,
  editable,
  busy,
  onRemoveMember,
  onJumpToRecipient,
}: TeamMemberInspectorTabsProps): ReactElement {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<InspectorTabId>(initialTab ?? 'output');
  const [seenNonce, setSeenNonce] = useState<number>(focusTabNonce);

  if (focusTabNonce !== seenNonce) {
    setSeenNonce(focusTabNonce);
    if (initialTab !== undefined) {
      setActiveTab(initialTab);
    }
  }

  const targetSnapshotId = member.activeSnapshotId ?? member.latestSnapshotId ?? null;
  const consoleStream = useSnapshotConsoleStream({
    client: streamClient,
    workspaceId: member.workspaceId ?? null,
    snapshotId: targetSnapshotId,
    filter: member.snapshotFilter ?? null,
    enabled: targetSnapshotId !== null,
    fallbackText: member.liveStreamText,
  });

  const minMembersLocked = memberCount !== undefined && memberCount <= TEAM_SIZE_MIN;
  const removeDisabledReason = minMembersLocked
    ? t('organization.team.removeMinMembersHint', { min: TEAM_SIZE_MIN })
    : undefined;
  const tabs: readonly { readonly id: InspectorTabId; readonly label: string; readonly count: number | null }[] = [
    { id: 'output', label: t('organization.folder.tabOutput'), count: null },
    { id: 'activity', label: '활동/콘솔', count: null },
    { id: 'prompt', label: t('organization.folder.tabPrompt'), count: member.receivedPrompts.length },
    { id: 'exchanges', label: t('organization.folder.tabExchanges'), count: member.outgoingExchanges.length },
  ];

  return (
    <section className="flex flex-col min-w-0 space-y-3">
      <div className="px-4 py-2.5 rounded-2xl bg-[var(--secondary)]/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <MemberIdentityMeta member={member} />
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div role="tablist" className="inline-flex items-center p-0.5 rounded-xl bg-[var(--secondary)]/80">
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
                    data-testid={`org-member-tab-${tab.id}`}
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors duration-150 cursor-pointer ${tabCls} ${TW_FOCUS_RING}`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== null ? (
                      <span className="font-mono tabular-nums opacity-75">{String(tab.count)}</span>
                    ) : null}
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
        {activeTab !== 'activity' ? (
          <McpConnectionProofStrip
            streamText={consoleStream.text}
            compact
            className="pt-2 border-t border-[var(--card-border)]/70"
          />
        ) : null}
      </div>
      <div role="tabpanel" className="px-1 py-1 min-w-0">
        {activeTab === 'output' ? (
          <InspectorOutputPane member={member} consoleStream={consoleStream} />
        ) : null}
        {activeTab === 'activity' ? (
          <InspectorActivityPane member={member} consoleStream={consoleStream} />
        ) : null}
        {activeTab === 'prompt' ? <InspectorPromptsPane prompts={member.receivedPrompts} /> : null}
        {activeTab === 'exchanges' ? (
          <InspectorExchangesPane
            exchanges={member.outgoingExchanges}
            onJumpToRecipient={onJumpToRecipient}
          />
        ) : null}
      </div>
    </section>
  );
}
