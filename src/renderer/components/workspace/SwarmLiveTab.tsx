import { useEffect, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isSwarmRunCompletedState,
  normalizeSwarmRunViewForDisplay,
} from '../../api/swarmLiveSyncHelpers';
import { ArrowRightIcon, SearchIcon } from '../icons/MonolineIcons';
import { SwarmTopologyGraph } from '../common/SwarmTopologyGraph';
import {
  resolveSwarmMemberDisplayState,
  swarmMemberStateLabelKey,
  swarmRunStateLabelKey,
} from '../common/swarmStateLabels';
import type {
  AgentProfileView,
  SwarmMemberView,
  SwarmRunView,
  SwarmSubTabId,
} from '../types/uiModels';
import { RunListGroup, RunListRow } from './RunList';
import { formatElapsedDuration, formatRunTimestamp } from './runListFormat';

export interface SwarmLiveTabProps {
  readonly swarm: SwarmRunView | null;
  readonly swarmHistory?: readonly SwarmRunView[] | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly mutationsLocked: boolean;
  readonly onSelectSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly onOpenSwarmStudioForRun?: ((swarmRunId: string) => void) | undefined;
  readonly onOpenDagStudioForSwarm?: ((swarmRunId: string) => void) | undefined;
  readonly onShutdownSwarmRun?: ((swarmRunId: string) => void | Promise<void>) | undefined;
  readonly shutdownPending?: boolean | undefined;
  readonly onToggleFavoriteSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly onRenameSwarmRun?: ((swarmRunId: string, newTitle: string) => void) | undefined;
  readonly onDeleteSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly onSelectMemberSnapshot: (member: SwarmMemberView) => void;
  readonly onSwitchMemberModel: (memberId: string, newProfileId: string) => Promise<void>;
  readonly onPostBoardMessage: (body: string) => Promise<void>;
}

function formatTimeMs(ms: number): string {
  const date = new Date(ms);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** Tab 2: Antigravity-inspired Swarm · Live view (Board, Members, and Play/Pause Replay Graph). */
export function SwarmLiveTab({
  swarm,
  swarmHistory = [],
  profiles,
  mutationsLocked,
  onSelectSwarmRun,
  onOpenSwarmStudioForRun,
  onShutdownSwarmRun,
  shutdownPending = false,
  onToggleFavoriteSwarmRun,
  onRenameSwarmRun,
  onDeleteSwarmRun,
  onSelectMemberSnapshot,
  onSwitchMemberModel,
  onPostBoardMessage,
}: SwarmLiveTabProps): ReactElement {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<SwarmSubTabId>('board');
  const [boardSearch, setBoardSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [switchingMemberId, setSwitchingMemberId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isSwarmActive =
    swarm !== null && (swarm.state === 'ACTIVE' || swarm.state === 'CONVERGING');

  useEffect(() => {
    if (!isSwarmActive) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isSwarmActive]);

  const sortSwarmsByFavorite = (runs: readonly SwarmRunView[]): readonly SwarmRunView[] =>
    [...runs].sort((a, b) => (a.favorite === true ? 0 : 1) - (b.favorite === true ? 0 : 1));

  const activeSwarmRuns = sortSwarmsByFavorite(
    swarmHistory.filter((r) => r.state === 'ACTIVE' || r.state === 'CONVERGING'),
  );
  const completedSwarmRuns = sortSwarmsByFavorite(
    swarmHistory.filter((r) => r.state !== 'ACTIVE' && r.state !== 'CONVERGING'),
  );

  // When swarmHistory is provided (Right Sidebar Pane), render ONLY the compact 1:N run list;
  // clicking a row opens that exact swarm in the center Swarm Studio.
  if (swarmHistory.length > 0) {
    const renderRunRows = (runs: readonly SwarmRunView[]): ReactElement[] =>
      runs.map((run) => (
        <RunListRow
          key={run.swarmRunId}
          testId={`swarm-run-row-${run.swarmRunId}`}
          title={run.title}
          timeLabel={formatRunTimestamp(run.timestampMs)}
          status={
            run.state === 'ACTIVE' || run.state === 'CONVERGING'
              ? 'active'
              : run.state === 'ABORTED'
                ? 'failed'
                : 'completed'
          }
          selected={swarm?.swarmRunId === run.swarmRunId}
          favorite={run.favorite}
          onOpen={() => {
            onSelectSwarmRun?.(run.swarmRunId);
            onOpenSwarmStudioForRun?.(run.swarmRunId);
          }}
          onToggleFavorite={
            onToggleFavoriteSwarmRun !== undefined
              ? () => {
                  onToggleFavoriteSwarmRun(run.swarmRunId);
                }
              : undefined
          }
          favoriteAriaLabel={t('swarm.liveTab.favoriteAria', { title: run.title })}
          onRename={
            onRenameSwarmRun !== undefined
              ? (newTitle) => {
                  onRenameSwarmRun(run.swarmRunId, newTitle);
                }
              : undefined
          }
          renameAriaLabel={t('swarm.liveTab.renameAria', { title: run.title })}
          onDelete={
            onDeleteSwarmRun !== undefined
              ? () => {
                  onDeleteSwarmRun(run.swarmRunId);
                }
              : undefined
          }
          deleteAriaLabel={t('swarm.liveTab.deleteAria', { title: run.title })}
        />
      ));

    return (
      <div
        data-testid="swarm-run-history-section"
        className="p-3 space-y-4 overflow-y-auto codex-scroll"
      >
        {activeSwarmRuns.length > 0 ? (
          <RunListGroup heading={t('swarm.liveTab.activeGroup')}>{renderRunRows(activeSwarmRuns)}</RunListGroup>
        ) : null}
        {completedSwarmRuns.length > 0 ? (
          <RunListGroup heading={t('swarm.liveTab.historyGroup')}>
            {renderRunRows(completedSwarmRuns)}
          </RunListGroup>
        ) : null}
      </div>
    );
  }

  if (swarm === null) {
    return (
      <div className="p-4 text-xs text-[var(--muted-foreground)]">
        {t('swarm.liveTab.noRun')}
      </div>
    );
  }

  const displaySwarm = normalizeSwarmRunViewForDisplay(swarm);
  const isRunCompleted = isSwarmRunCompletedState(displaySwarm.state);

  const normalizedSearch = boardSearch.trim().toLowerCase();
  const filteredPosts = displaySwarm.messages.filter((msg) => {
    const isUnread = msg.sequence > displaySwarm.committedSeenWatermark;
    if (unreadOnly && !isUnread) {
      return false;
    }
    if (normalizedSearch.length === 0) {
      return true;
    }
    return (
      msg.authorRosterName.toLowerCase().includes(normalizedSearch) ||
      msg.recipients.some((r) => r.toLowerCase().includes(normalizedSearch)) ||
      msg.body.toLowerCase().includes(normalizedSearch) ||
      `#${String(msg.sequence)}`.includes(normalizedSearch)
    );
  });

  const coordinator = displaySwarm.members.find((m) => m.roleKind === 'COORDINATOR') ?? null;
  const activeMembers = displaySwarm.members.filter(
    (m) =>
      m.roleKind !== 'COORDINATOR' &&
      (m.memberState === 'WORKING' || m.memberState === 'WAKE_QUEUED'),
  );
  const standbyMembers = displaySwarm.members.filter(
    (m) =>
      m.roleKind !== 'COORDINATOR' &&
      m.memberState !== 'WORKING' &&
      m.memberState !== 'WAKE_QUEUED',
  );

  const handleBoardSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const trimmed = draftMessage.trim();
    if (trimmed.length === 0 || mutationsLocked || isPosting) {
      return;
    }
    setIsPosting(true);
    try {
      await onPostBoardMessage(trimmed);
      setDraftMessage('');
    } finally {
      setIsPosting(false);
    }
  };

  const handleModelChange = async (memberId: string, newProfileId: string): Promise<void> => {
    if (mutationsLocked) {
      return;
    }
    setSwitchingMemberId(memberId);
    try {
      await onSwitchMemberModel(memberId, newProfileId);
    } finally {
      setSwitchingMemberId(null);
    }
  };

  const renderGraph = (): ReactElement => (
    <SwarmTopologyGraph
      swarm={displaySwarm}
      mode="compact"
      onSelectMember={onSelectMemberSnapshot}
      onOpenMemberStream={onSelectMemberSnapshot}
    />
  );

  let insertedUnreadDivider = false;

  return (
    <div className="p-4 space-y-3 overflow-y-auto codex-scroll">

      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--card-border)]">
        <div className="flex items-center gap-3.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setSubTab('board');
            }}
            className={
              subTab === 'board'
                ? 'font-semibold border-b-2 border-[var(--foreground)] pb-1 text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] pb-1'
            }
          >
            {t('swarm.liveTab.tabBoard')} <span className="font-mono tabular-nums">{displaySwarm.messages.length}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('members');
            }}
            className={
              subTab === 'members'
                ? 'font-semibold border-b-2 border-[var(--foreground)] pb-1 text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] pb-1'
            }
          >
            {t('swarm.liveTab.tabMembers')} <span className="font-mono tabular-nums">{displaySwarm.members.length}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('graph');
            }}
            className={
              subTab === 'graph'
                ? 'font-semibold border-b-2 border-[var(--foreground)] pb-1 text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] pb-1'
            }
          >
            {t('swarm.liveTab.tabGraph')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span
            data-testid="swarm-live-elapsed-badge"
            className="text-[11px] text-[var(--muted-foreground)] tabular-nums"
          >
            {t('swarm.liveTab.elapsed', { elapsed: formatElapsedDuration(displaySwarm.timestampMs, displaySwarm.endedAtMs, nowMs) })}
          </span>

          <span
            className={
              displaySwarm.state === 'ACTIVE'
                ? 'inline-flex items-center gap-1.5 text-[11px] text-[var(--success)]'
                : displaySwarm.state === 'ABORTED'
                  ? 'inline-flex items-center gap-1.5 text-[11px] text-[var(--error)]'
                  : isSwarmRunCompletedState(displaySwarm.state)
                    ? 'inline-flex items-center gap-1.5 text-[11px] text-[var(--success)]'
                    : 'inline-flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]'
            }
          >
            <span
              className={
                displaySwarm.state === 'ACTIVE' || isSwarmRunCompletedState(displaySwarm.state)
                  ? 'w-1.5 h-1.5 rounded-full bg-[var(--success)]'
                  : displaySwarm.state === 'ABORTED'
                    ? 'w-1.5 h-1.5 rounded-full bg-[var(--error)]'
                    : 'w-1.5 h-1.5 rounded-full bg-[var(--border)]'
              }
              aria-hidden="true"
            />
            <span>{t(swarmRunStateLabelKey(displaySwarm.state))}</span>
          </span>

          {isSwarmActive && onShutdownSwarmRun !== undefined ? (
            <button
              type="button"
              data-testid="swarm-live-shutdown-button"
              disabled={shutdownPending}
              onClick={() => {
                if (!shutdownPending) {
                  void onShutdownSwarmRun(displaySwarm.swarmRunId);
                }
              }}
              className="px-2 py-0.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-soft)] text-[var(--error)] text-[11px] font-semibold hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {t(shutdownPending ? 'swarm.header.shutdownRequesting' : 'swarm.header.shutdown')}
            </button>
          ) : null}
        </div>
      </div>

      {subTab === 'board' ? (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <div className="flex-1 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)]">
              <SearchIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
              <input
                type="search"
                value={boardSearch}
                onChange={(event) => {
                  setBoardSearch(event.target.value);
                }}
                placeholder={t('swarm.liveTab.searchPlaceholder')}
                aria-label={t('swarm.board.searchAria')}
                className="w-full bg-transparent text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setUnreadOnly((prev) => !prev);
              }}
              aria-pressed={unreadOnly}
              className={
                unreadOnly
                  ? 'px-2.5 py-1 rounded-lg border border-[var(--foreground)] bg-[var(--secondary)] font-mono text-xs text-[var(--foreground)]'
                  : 'px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] font-mono text-xs text-[var(--muted-foreground)]'
              }
            >
              {t('swarm.liveTab.newFilter')}
            </button>
          </div>

          <div className="space-y-2">
            {filteredPosts.length === 0 ? (
              <div className="py-4 text-center text-xs text-[var(--muted-foreground)]">
                {t('swarm.liveTab.noMatches')}
              </div>
            ) : (
              filteredPosts.map((msg) => {
                const isUnread = msg.sequence > displaySwarm.committedSeenWatermark;
                let showNewDivider = false;
                if (isUnread && !insertedUnreadDivider && !unreadOnly) {
                  insertedUnreadDivider = true;
                  showNewDivider = true;
                }
                const authorMember = displaySwarm.members.find(
                  (m) => m.rosterName === msg.authorRosterName,
                );
                const isAuthorWorking = authorMember?.memberState === 'WORKING';

                return (
                  <div key={msg.messageId} className="space-y-1.5">
                    {showNewDivider ? (
                      <div className="flex items-center gap-2 py-0.5">
                        <span className="font-mono text-[11px] font-semibold text-[var(--link)]">
                          {t('swarm.liveTab.newFilter')}
                        </span>
                        <div className="flex-1 border-t border-[var(--link)] opacity-40" />
                      </div>
                    ) : null}

                    <div
                      className={
                        isUnread
                          ? 'p-2.5 rounded-xl border border-[var(--link)] bg-[var(--card)] flex items-start gap-2'
                          : 'p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] flex items-start gap-2'
                      }
                    >
                      <div className="relative w-6 h-6 rounded-md bg-[var(--secondary)] flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 text-[var(--foreground)]">
                        <span>{msg.authorRosterName.slice(0, 2)}</span>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[var(--card)] ${
                            isAuthorWorking ? 'bg-[var(--success)]' : 'bg-[var(--border)]'
                          }`}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-0.5 text-xs">
                        <div className="flex items-center justify-between gap-1 font-mono">
                          <div className="inline-flex items-center gap-1 min-w-0 truncate">
                            <strong className="text-[var(--foreground)]">
                              @{msg.authorRosterName}
                            </strong>
                            <ArrowRightIcon className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" />
                            <span className="text-[var(--muted-foreground)] truncate">
                              {msg.mentionsAll
                                ? '@all'
                                : msg.recipients.map((r) => `@${r}`).join(' ') || t('swarm.board.recipientBoard')}
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums shrink-0">
                            #{msg.sequence} · {formatTimeMs(msg.submittedAtMs)}
                          </span>
                        </div>
                        <div className="text-[var(--foreground)] leading-relaxed break-words">
                          {msg.body}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={(event) => void handleBoardSubmit(event)} className="flex gap-1.5 pt-1">
            <input
              type="text"
              value={draftMessage}
              onChange={(event) => {
                setDraftMessage(event.target.value);
              }}
              disabled={mutationsLocked || isPosting}
              placeholder={t('swarm.liveTab.composerPlaceholder')}
              aria-label={t('swarm.liveTab.composerAria')}
              className="flex-1 px-2.5 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none focus:border-[var(--border)]"
            />
            <button
              type="submit"
              disabled={mutationsLocked || isPosting || draftMessage.trim().length === 0}
              className="px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-40"
            >
              {t('swarm.board.post')}
            </button>
          </form>
        </div>
      ) : null}

      {subTab === 'members' ? (
        <div className="space-y-3">
          {coordinator !== null ? (
            <button
              type="button"
              onClick={() => {
                onSelectMemberSnapshot(coordinator);
              }}
              className="w-full text-left px-3 py-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className="font-mono font-semibold text-[var(--foreground)]">
                  @{coordinator.rosterName}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] font-mono text-[10px]">
                  {t('swarm.roles.coordinator')}
                </span>
              </div>
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                {coordinator.modelLabel} · {t('swarm.common.seenSeq', { seq: coordinator.committedSeenSeq })}
              </span>
            </button>
          ) : null}

          <div className="space-y-1.5">
            <div className="text-[11px] text-[var(--muted-foreground)] px-0.5 tabular-nums">
              {t('swarm.liveTab.activeCount', { count: activeMembers.length })}
            </div>
            {activeMembers.length === 0 ? (
              <div className="px-2 py-1.5 text-xs text-[var(--muted-foreground)]">
                {t('swarm.liveTab.noActiveTurns')}
              </div>
            ) : (
              activeMembers.map((member) => (
                <button
                  key={member.memberId}
                  type="button"
                  onClick={() => {
                    onSelectMemberSnapshot(member);
                  }}
                  className="w-full text-left p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--border)] space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                    <span className="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[var(--success)] shrink-0"
                        aria-hidden="true"
                      />
                      <strong className="text-[var(--foreground)]">
                        @{member.rosterName}
                      </strong>
                      <span className="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[var(--link)] text-[11px] font-sans">
                        {t(swarmMemberStateLabelKey(member.memberState, isRunCompleted))}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] text-[10px]">
                        {member.workspaceMode}
                      </span>
                    </span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {member.modelLabel}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {t('swarm.liveTab.memberProgress', { seen: member.committedSeenSeq, target: member.inflightTargetSeq, turns: member.turnsUsed })}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-[var(--muted-foreground)] px-0.5 tabular-nums">
              {t(isRunCompleted ? 'swarm.liveTab.completedCount' : 'swarm.liveTab.standbyCount', { count: standbyMembers.length })}
            </div>
            {standbyMembers.map((member) => {
              const canSwitchModel =
                !isRunCompleted &&
                (member.memberState === 'SUSPENDED_QUOTA' || member.memberState === 'WAITING') &&
                profiles.length > 0;
              return (
                <div
                  key={member.memberId}
                  className="p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMemberSnapshot(member);
                    }}
                    className="text-left flex-1 min-w-0 space-y-0.5"
                  >
                    <div className="font-mono flex items-center gap-1.5 flex-wrap">
                      <strong className="text-[var(--foreground)]">@{member.rosterName}</strong>
                      <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] text-[10px]">
                        {member.workspaceMode}
                      </span>
                      {member.memberState === 'SUSPENDED_QUOTA' ? (
                        <span className="px-1.5 py-0.5 rounded-lg bg-[var(--warning-soft)] text-[var(--warning)] text-[11px] font-sans">
                          {t('swarm.state.suspendedQuota')}
                        </span>
                      ) : (
                        <span className={resolveSwarmMemberDisplayState(member.memberState, isRunCompleted) === 'COMPLETED' ? 'sr-only' : 'text-[11px] text-[var(--muted-foreground)] font-sans'}>
                          {t(swarmMemberStateLabelKey(member.memberState, isRunCompleted))}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                      {t('swarm.common.seenSeq', { seq: member.committedSeenSeq })}
                    </div>
                  </button>

                  {canSwitchModel ? (
                    <select
                      aria-label={t('swarm.common.switchModelAria', { name: `@${member.rosterName}` })}
                      value={member.profileId}
                      disabled={mutationsLocked || switchingMemberId === member.memberId}
                      onChange={(event) => void handleModelChange(member.memberId, event.target.value)}
                      className="px-1.5 py-1 rounded-lg bg-[var(--secondary)] border border-[var(--border)] font-mono text-[11px] text-[var(--foreground)] cursor-pointer shrink-0"
                    >
                      {profiles.map((profile) => (
                        <option key={profile.profileId} value={profile.profileId}>
                          {profile.preferredModel ?? profile.displayName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)] shrink-0">
                      {member.modelLabel}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {subTab === 'graph' ? renderGraph() : null}
    </div>
  );
}
