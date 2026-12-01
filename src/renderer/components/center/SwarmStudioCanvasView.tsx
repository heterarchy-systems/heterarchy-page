import { useEffect, useMemo, useRef, useState, type ReactElement, type SubmitEvent } from 'react';
import { motion } from 'motion/react';
import type { ExecutionModelModeControl } from './ExecutionModelModePicker';
import { executionModelExclusions } from '../../config/executionModelMode';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  SearchIcon,
  SwarmNodesIcon,
} from '../icons/MonolineIcons';
import { SwarmStudioHeaderActions } from './SwarmStudioHeaderActions';
import type {
  AgentProfileView,
  ApprovalMode,
  StreamDisplayState,
  SwarmMemberView,
  SwarmRunView,
} from '../types/uiModels';
import { formatElapsedDuration } from '../workspace/runListFormat';
import { isModelExcluded, type ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import { AgentStreamWithSubagentsPane } from './AgentStreamWithSubagentsPane';
import { SwarmTopologyGraph } from '../common/SwarmTopologyGraph';
import { FlowCompletionBanner } from '../common/FlowCompletionBanner';
import {
  extractCleanSwarmBoardSummary,
  resolveSwarmMemberDisplayState,
} from './executionFlowCompletion';
import { resolveStreamStatusLabel, resolveSwarmMemberAllowSubagents } from './dagNodeSubagentSlots';
import {
  mapMemberRoleToSubagentRole,
  normalizeStreamForPane,
  resolveSwarmMemberDispatchedPrompt,
} from './nodeDispatchedPrompt';
import {
  formatSwarmRunStatusBadge,
  isSwarmRunCompletedState,
  normalizeSwarmRunViewForDisplay,
  resolveSwarmActiveMember,
  type SwarmFocusedSelection,
} from '../../api/swarmLiveSyncHelpers';

export type SwarmShutdownOutcome =
  | { readonly kind: 'confirmed_aborted' }
  | { readonly kind: 'still_active'; readonly message: string }
  | { readonly kind: 'unconfirmed'; readonly message: string };

type ShutdownRequestPhase =
  | { readonly kind: 'requesting'; readonly startedAtMs: number }
  | { readonly kind: 'error'; readonly message: string };

type StudioSurfaceTab = 'stream' | 'board' | 'members' | 'graph';

const LONG_BOARD_MESSAGE_THRESHOLD = 360;

export interface SwarmStudioCanvasViewProps {
  readonly swarm: SwarmRunView | null;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly profiles: readonly AgentProfileView[];
  readonly mutationsLocked: boolean;
  readonly selectedMemberName: string | null;
  readonly memberStream: StreamDisplayState | null;
  readonly swarmAgentCount?: number | undefined;
  readonly onChangeSwarmAgentCount?: ((count: number) => void) | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly modelMode?: ExecutionModelModeControl | undefined;
  readonly onChangeExcludedModelIds?: ((next: readonly string[]) => void) | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onChangeAgentSlots?: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly isPaused?: boolean | undefined;
  readonly isLocallyDriving?: boolean | undefined;
  readonly onPauseSwarmRun?: (() => void | Promise<void>) | undefined;
  readonly onResumeSwarmRun?: ((swarmRunId: string) => void | Promise<void>) | undefined;
  readonly onRefreshSwarmRun?: (() => void) | undefined;
  readonly onSelectSwarmRun: (swarmRunId: string) => void;
  readonly onSelectMember: (member: SwarmMemberView) => void;
  readonly onSwitchMemberModel: (memberId: string, newProfileId: string) => Promise<void>;
  readonly onPostBoardMessage: (body: string) => Promise<void>;
  readonly onShutdownSwarmRun?:
    | ((swarmRunId: string) => Promise<SwarmShutdownOutcome>)
    | ((swarmRunId: string) => Promise<void>)
    | ((swarmRunId: string) => void)
    | undefined;
  readonly onDeleteSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly onChangeApprovalMode?: ((next: ApprovalMode) => void) | undefined;
  /** Retained as optional for backward caller compatibility; Swarm does not use DAG. */
  readonly onJumpToDagStudio?: ((swarmRunId?: string) => void) | undefined;
  readonly onBackToConversation: () => void;
}

function ClockElapsedIcon({
  className = 'w-3.5 h-3.5',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 4.75V8l2.25 1.5" />
    </svg>
  );
}

function formatTimeMs(ms: number): string {
  const date = new Date(ms);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function roleDisplayLabel(roleKind: SwarmMemberView['roleKind']): string {
  switch (roleKind) {
    case 'COORDINATOR':
      return 'Coordinator';
    case 'VERIFIER':
      return 'Verifier';
    case 'HELPER':
      return 'Helper';
    case 'MONITOR':
      return 'Monitor';
    case 'WORKER':
      return 'Worker';
  }
}

function memberStateDotClass(
  state: SwarmMemberView['memberState'],
  isRunCompleted = false,
): string {
  if (isRunCompleted && state === 'WAITING') {
    return 'bg-[var(--success)]';
  }
  switch (state) {
    case 'WORKING':
    case 'WAKE_QUEUED':
      return 'bg-[var(--success)]';
    case 'WAITING':
      return 'bg-[var(--muted-foreground)]/60';
    case 'SUSPENDED_QUOTA':
      return 'bg-[var(--warning)]';
    case 'KILLED':
      return 'bg-[var(--error)]';
    case 'STOPPED':
      return 'bg-[var(--border)]';
  }
}

function memberStatePillClass(
  state: SwarmMemberView['memberState'],
  isRunCompleted = false,
): string {
  if (isRunCompleted && state === 'WAITING') {
    return 'bg-[var(--success-soft)] text-[var(--success)]';
  }
  switch (state) {
    case 'WORKING':
    case 'WAKE_QUEUED':
      return 'bg-[var(--success-soft)] text-[var(--success)]';
    case 'SUSPENDED_QUOTA':
      return 'bg-[var(--warning-soft)] text-[var(--warning)]';
    case 'KILLED':
      return 'bg-[var(--error-soft)] text-[var(--error)]';
    case 'WAITING':
    case 'STOPPED':
      return 'bg-[var(--secondary)] text-[var(--muted-foreground)]';
  }
}

function formatSwarmMemberHeaderStatus(
  memberStream: StreamDisplayState | null,
  isRunAborted: boolean,
  isRunCompleted: boolean,
  memberState: SwarmMemberView['memberState'],
): string {
  const displayState = resolveSwarmMemberDisplayState(memberState, isRunCompleted);
  if (memberStream === null) {
    return displayState;
  }
  if (isRunAborted) {
    return `SHUTDOWN · 0..${String(memberStream.offset)}B`;
  }
  if (isRunCompleted || memberStream.isCompleted) {
    return `COMPLETED · 0..${String(memberStream.offset)}B`;
  }
  if (memberStream.isStreaming) {
    return `LIVE · 0..${String(memberStream.offset)}B`;
  }
  return memberStream.statusLabel;
}

function SwarmMemberStreamSurface({
  swarm,
  activeMember,
  memberStream,
  agentSlots,
  approvalMode,
  isRunAborted,
  isRunCompleted,
  isPaused,
}: {
  readonly swarm: SwarmRunView;
  readonly activeMember: SwarmMemberView | null;
  readonly memberStream: StreamDisplayState | null;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode: ApprovalMode | undefined;
  readonly isRunAborted: boolean;
  readonly isRunCompleted: boolean;
  readonly isPaused: boolean;
}): ReactElement {
  if (activeMember === null) {
    return (
      <div className="min-h-[24rem] flex items-center justify-center rounded-2xl bg-[var(--sidebar)]/40 px-5 py-10 text-xs text-[var(--muted-foreground)] font-mono">
        왼쪽 로스터에서 에이전트를 선택하면 실시간 작업 스트림이 표시됩니다.
      </div>
    );
  }
  const allowSubagents = resolveSwarmMemberAllowSubagents(activeMember, agentSlots);
  const dispatchedPrompt = resolveSwarmMemberDispatchedPrompt({
    swarm,
    member: activeMember,
    allowSubagents,
    approvalMode,
    agentSlots,
  });
  const displayState = resolveSwarmMemberDisplayState(activeMember.memberState, isRunCompleted);
  const paneInput = normalizeStreamForPane({
    stream: memberStream,
    fallbackKey: `pending-member-${activeMember.memberId}`,
    fallbackStatusLabel: displayState,
    emptyPlaceholderText: isRunCompleted
      ? `@${activeMember.rosterName} 에이전트 작업이 완료되었습니다. 공유 보드 또는 상단 완료 요약에서 결과를 확인하세요.`
      : `@${activeMember.rosterName} 에이전트의 실시간 출력 스트림을 대기 중입니다.`,
    isRunAborted,
    isPaused,
  });
  const badgeToneClass = isRunAborted
    ? 'text-[11px] font-semibold text-[var(--error)] tabular-nums'
    : isRunCompleted
      ? 'text-[11px] font-semibold text-[var(--success)] tabular-nums'
      : 'text-[11px] text-[var(--link)] tabular-nums';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${memberStateDotClass(activeMember.memberState, isRunCompleted)}`}
            aria-hidden="true"
          />
          <span className="font-semibold text-[var(--foreground)]">@{activeMember.rosterName}</span>
          <span className="text-[var(--muted-foreground)]">
            · {roleDisplayLabel(activeMember.roleKind)} · {activeMember.modelLabel}
          </span>
        </div>
        <span className={badgeToneClass}>
          {formatSwarmMemberHeaderStatus(
            memberStream,
            isRunAborted,
            isRunCompleted,
            activeMember.memberState,
          )}
        </span>
      </div>

      <div className="flex-1 min-h-[24rem] overflow-y-auto codex-scroll pb-3">
        <AgentStreamWithSubagentsPane
          streamKey={paneInput.streamKey}
          text={paneInput.text}
          offset={paneInput.offset}
          isCompleted={paneInput.isCompleted}
          isStreaming={paneInput.isStreaming}
          statusLabel={resolveStreamStatusLabel(
            isRunAborted,
            isPaused,
            paneInput.rawStatusLabel,
          )}
          errorMessage={paneInput.errorMessage}
          emptyMainPlaceholder={paneInput.emptyMainPlaceholder}
          dispatchedPrompt={dispatchedPrompt}
          nodeRole={mapMemberRoleToSubagentRole(activeMember.roleKind)}
          allowSubagents={allowSubagents}
        />
      </div>
    </>
  );
}

/**
 * Antigravity-benchmarked Swarm Studio workspace.
 * Strictly separated from DAG: provides an overview roster grouped by live state,
 * expansive per-agent live streams, collapsible shared board messages (#seq),
 * and interactive role-tier collaboration topology.
 */
export function SwarmStudioCanvasView({
  swarm,
  swarmHistory,
  profiles,
  mutationsLocked,
  selectedMemberName,
  memberStream,
  excludedModelIds: excludedModelIdsProp,
  modelMode,
  agentSlots,
  isPaused = false,
  isLocallyDriving = true,
  onPauseSwarmRun,
  onResumeSwarmRun,
  onRefreshSwarmRun,
  onSelectSwarmRun,
  onSelectMember,
  onSwitchMemberModel,
  onPostBoardMessage,
  onShutdownSwarmRun,
  onDeleteSwarmRun,
  approvalMode,
  onChangeApprovalMode,
  onBackToConversation,
}: SwarmStudioCanvasViewProps): ReactElement {
  const [focusedSelection, setFocusedSelection] = useState<SwarmFocusedSelection | null>(null);
  const focusMember = (memberId: string): void =>
    setFocusedSelection({ memberId, syncedSelectedName: selectedMemberName, syncedRunId: swarm?.swarmRunId ?? null });
  const [surfaceTab, setSurfaceTab] = useState<StudioSurfaceTab>('stream');
  const [boardSearch, setBoardSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [expandedMsgIds, setExpandedMsgIds] = useState<Readonly<Record<string, boolean>>>({});
  const [draftMessage, setDraftMessage] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [switchingMemberId, setSwitchingMemberId] = useState<string | null>(null);

  const [shutdownPhaseByRunId, setShutdownPhaseByRunId] = useState<
    Readonly<Record<string, ShutdownRequestPhase>>
  >({});
  const inFlightShutdownIdsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef<boolean>(true);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const modelModeValue = modelMode?.value;
  const lockedExclusions = useMemo(
    () => (modelModeValue === undefined ? [] : executionModelExclusions(modelModeValue, [])),
    [modelModeValue],
  );
  const effectiveExcludedModelIds = useMemo(
    () => [...(excludedModelIdsProp ?? []), ...lockedExclusions],
    [excludedModelIdsProp, lockedExclusions],
  );
  const runExcludedModelIds = swarm?.excludedModelIds ?? effectiveExcludedModelIds;
  const allowedProfiles = profiles.filter(
    (p) =>
      !isModelExcluded(p.preferredModel ?? '', runExcludedModelIds) &&
      !isModelExcluded(p.stableName, runExcludedModelIds),
  );

  const currentRunId = swarm?.swarmRunId ?? null;
  const isRunAborted = swarm?.state === 'ABORTED';
  const isRunActive =
    swarm !== null &&
    !isRunAborted &&
    !isPaused &&
    (swarm.state === 'ACTIVE' || swarm.state === 'CONVERGING');

  const rawShutdownPhase =
    currentRunId !== null ? shutdownPhaseByRunId[currentRunId] : undefined;
  const isShutdownRequesting = !isRunAborted && rawShutdownPhase?.kind === 'requesting';
  const shutdownErrorMessage =
    !isRunAborted && rawShutdownPhase?.kind === 'error' ? rawShutdownPhase.message : null;

  useEffect(() => {
    if (!isRunActive) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isRunActive]);

  // Reflect server state while quiescing stale WAKE_QUEUED/WORKING badges on finished runs
  const serverSwarm: SwarmRunView | null = useMemo(
    () => (swarm !== null ? normalizeSwarmRunViewForDisplay(swarm) : null),
    [swarm],
  );
  const isRunCompleted = serverSwarm !== null && isSwarmRunCompletedState(serverSwarm.state);
  const completedBoardSummary = useMemo(
    () => (isRunCompleted ? extractCleanSwarmBoardSummary(serverSwarm) : null),
    [isRunCompleted, serverSwarm],
  );
  const elapsedFormatted = formatElapsedDuration(
    serverSwarm?.timestampMs,
    serverSwarm?.endedAtMs,
    nowMs,
  );

  const handleTriggerShutdown = async (): Promise<void> => {
    if (swarm === null || swarm.state === 'ABORTED') {
      return;
    }
    const targetRunId = swarm.swarmRunId;
    if (inFlightShutdownIdsRef.current.has(targetRunId)) {
      return;
    }
    inFlightShutdownIdsRef.current.add(targetRunId);
    setShutdownPhaseByRunId((prev) => ({
      ...prev,
      [targetRunId]: { kind: 'requesting', startedAtMs: Date.now() },
    }));
    if (onShutdownSwarmRun === undefined) {
      inFlightShutdownIdsRef.current.delete(targetRunId);
      setShutdownPhaseByRunId((prev) => ({
        ...prev,
        [targetRunId]: {
          kind: 'error',
          message: 'Swarm 종료 핸들러가 연결되어 있지 않습니다.',
        },
      }));
      return;
    }
    try {
      const outcome = await onShutdownSwarmRun(targetRunId);
      if (!isMountedRef.current) {
        return;
      }
      if (outcome !== undefined && outcome.kind !== 'confirmed_aborted') {
        setShutdownPhaseByRunId((prev) => ({
          ...prev,
          [targetRunId]: { kind: 'error', message: outcome.message },
        }));
      } else {
        setShutdownPhaseByRunId((prev) => {
          if (prev[targetRunId] === undefined) {
            return prev;
          }
          return Object.fromEntries(
            Object.entries(prev).filter(([runId]) => runId !== targetRunId),
          );
        });
      }
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Swarm 종료 요청이 실패했습니다. 서버 상태를 재확인해 주세요.';
      setShutdownPhaseByRunId((prev) => ({
        ...prev,
        [targetRunId]: { kind: 'error', message },
      }));
    } finally {
      inFlightShutdownIdsRef.current.delete(targetRunId);
    }
  };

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
    const targetProfile = profiles.find((p) => p.profileId === newProfileId);
    if (
      targetProfile !== undefined &&
      isModelExcluded(targetProfile.preferredModel ?? '', runExcludedModelIds)
    ) {
      return;
    }
    setSwitchingMemberId(memberId);
    try {
      await onSwitchMemberModel(memberId, newProfileId);
    } finally {
      setSwitchingMemberId(null);
    }
  };

  const activeMember = resolveSwarmActiveMember({ members: serverSwarm?.members, focusedSelection, selectedMemberName, currentRunId });

  const workingMembers =
    serverSwarm?.members.filter(
      (m) => m.memberState === 'WORKING' || m.memberState === 'WAKE_QUEUED',
    ) ?? [];
  const waitingMembers =
    serverSwarm?.members.filter(
      (m) => m.memberState === 'WAITING' || m.memberState === 'SUSPENDED_QUOTA',
    ) ?? [];
  const endedMembers =
    serverSwarm?.members.filter(
      (m) => m.memberState === 'STOPPED' || m.memberState === 'KILLED',
    ) ?? [];

  const normalizedSearch = boardSearch.trim().toLowerCase();
  const filteredPosts =
    serverSwarm?.messages.filter((msg) => {
      const isUnread = msg.sequence > serverSwarm.committedSeenWatermark;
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
    }) ?? [];

  const runStatusBadge =
    serverSwarm === null ? null : formatSwarmRunStatusBadge(serverSwarm.state, isPaused);

  const renderRosterGroup = (
    heading: string,
    members: readonly SwarmMemberView[],
  ): ReactElement | null => {
    if (members.length === 0) {
      return null;
    }
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="font-mono text-[11px] font-semibold tracking-wide text-[var(--muted-foreground)]">
            {heading}
          </span>
          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {members.length}
          </span>
        </div>

        <div className="space-y-1">
          {members.map((member) => {
            const isSelected = activeMember?.memberId === member.memberId;
            const displayState = resolveSwarmMemberDisplayState(member.memberState, isRunCompleted);
            const canSwitch =
              !mutationsLocked &&
              !isRunCompleted &&
              allowedProfiles.length > 0 &&
              (member.memberState === 'WAITING' || member.memberState === 'SUSPENDED_QUOTA');

            return (
              <div
                key={member.memberId}
                className={`rounded-xl px-2.5 py-2 transition-colors duration-150 ${
                  isSelected
                    ? 'bg-[var(--secondary)]'
                    : 'hover:bg-[var(--sidebar)]'
                }`}
              >
                <button
                  type="button"
                  data-testid={`swarm-roster-member-${member.rosterName}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    focusMember(member.memberId);
                    onSelectMember(member);
                  }}
                  className="w-full cursor-pointer text-left space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${memberStateDotClass(member.memberState, isRunCompleted)}`}
                        aria-hidden="true"
                      />
                      <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                        @{member.rosterName}
                      </span>
                    </span>
                    <span className="rounded-lg bg-[var(--background)]/80 px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] shrink-0">
                      {roleDisplayLabel(member.roleKind)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pl-3.5 text-[11px] font-mono text-[var(--muted-foreground)]">
                    <span className="truncate">{member.modelLabel}</span>
                    <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                      <span>{member.workspaceMode}</span>
                      <span>seen #{member.committedSeenSeq}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pl-3.5">
                    <span
                      className={`rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-semibold ${memberStatePillClass(member.memberState, isRunCompleted)}`}
                    >
                      {displayState}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      turns {member.turnsUsed}
                    </span>
                  </div>
                </button>

                {canSwitch ? (
                  <div className="mt-2 pl-3.5">
                    <select
                      aria-label={`Switch model for @${member.rosterName}`}
                      value={member.profileId}
                      disabled={switchingMemberId === member.memberId}
                      onChange={(event) => {
                        void handleModelChange(member.memberId, event.target.value);
                      }}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 font-mono text-[11px] text-[var(--foreground)] focus:outline-none"
                    >
                      {allowedProfiles.map((prof) => (
                        <option key={prof.profileId} value={prof.profileId}>
                          {prof.displayName} ({prof.preferredModel ?? prof.stableName})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderGraphSurface = (): ReactElement => {
    if (serverSwarm === null) {
      return (
        <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-10 text-center font-mono text-xs text-[var(--muted-foreground)]">
          아직 협업 토폴로지에 표시할 공유 보드 메시지가 없습니다.
        </div>
      );
    }
    return (
      <SwarmTopologyGraph
        swarm={serverSwarm}
        mode="studio"
        selectedMemberId={activeMember?.memberId ?? null}
        agentSlots={agentSlots}
        onSelectMember={(member) => {
          focusMember(member.memberId);
          onSelectMember(member);
        }}
        onOpenMemberStream={(member) => {
          focusMember(member.memberId);
          onSelectMember(member);
          setSurfaceTab('stream');
        }}
      />
    );
  };

  return (
    <section
      aria-label="Dedicated Swarm Studio Canvas"
      data-testid="swarm-studio-canvas-view"
      className="flex-1 flex flex-col min-h-0 overflow-y-auto codex-scroll px-6 lg:px-8 pt-5 pb-3 bg-[var(--background)]"
    >
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-1 min-h-0 flex-col w-full max-w-none gap-5"
      >
        {/* 1) Clean Frameless Header */}
        <header className="border-b border-[var(--border)] pb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                aria-label="일반 대화 화면으로 돌아가기"
                onClick={onBackToConversation}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] whitespace-nowrap shrink-0"
              >
                <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
                <span>돌아가기</span>
              </button>

              <span className="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />

              <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)] truncate">
                {serverSwarm?.title ?? 'Swarm Live Studio'}
              </h2>

              {runStatusBadge !== null ? (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${runStatusBadge.cls}`}
                >
                  {runStatusBadge.label}
                </span>
              ) : null}
            </div>

            {serverSwarm !== null ? (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[var(--muted-foreground)] tabular-nums">
                <span>
                  {isRunCompleted
                    ? `전체 플로우 완료 · ${String(waitingMembers.length)}/${String(serverSwarm.members.length)} COMPLETED`
                    : `작업 중 ${String(workingMembers.length)} · 대기 ${String(waitingMembers.length)} (0-token idle)`}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="swarm-elapsed-time-badge"
                  className="inline-flex items-center gap-1.5"
                >
                  <ClockElapsedIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isShutdownRequesting
                      ? `종료 요청 중 · 경과 ${elapsedFormatted}`
                      : isPaused
                        ? `일시 중단됨 · 경과 ${elapsedFormatted}`
                        : isRunActive
                          ? `실행 중 · 경과 ${elapsedFormatted}`
                          : isRunAborted
                            ? `강제 종료됨 · 경과 ${elapsedFormatted}`
                            : `정산 완료 · 총 소요 ${elapsedFormatted}`}
                  </span>
                </span>
              </div>
            ) : null}
          </div>

          <SwarmStudioHeaderActions
            serverSwarm={serverSwarm}
            approvalMode={approvalMode}
            onChangeApprovalMode={onChangeApprovalMode}
            mutationsLocked={mutationsLocked}
            isRunActive={isRunActive}
            isRunAborted={isRunAborted}
            isPaused={isPaused}
            isLocallyDriving={isLocallyDriving}
            isShutdownRequesting={isShutdownRequesting}
            onRefreshSwarmRun={onRefreshSwarmRun}
            onPauseSwarmRun={onPauseSwarmRun}
            onResumeSwarmRun={onResumeSwarmRun}
            onTriggerShutdown={handleTriggerShutdown}
            onDeleteSwarmRun={onDeleteSwarmRun}
          />
        </header>

        {shutdownErrorMessage !== null ? (
          <div
            data-testid="swarm-shutdown-error-banner"
            role="alert"
            className="flex items-center justify-between gap-2 border-l border-[var(--error)] pl-3 py-1 text-xs text-[var(--error)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{shutdownErrorMessage}</span>
            </div>
            <span className="font-mono text-[11px] shrink-0">서버 상태 기준 복구됨</span>
          </div>
        ) : null}

        {/* Empty State (swarm === null): Clean minimal guidance + past native Swarm history */}
        {serverSwarm === null ? (
          <div data-testid="swarm-studio-empty-state" className="space-y-6 py-6">
            <div className="rounded-2xl bg-[var(--sidebar)]/50 px-6 py-10 text-center space-y-2.5">
              <SwarmNodesIcon className="w-4 h-4 mx-auto text-[var(--muted-foreground)]" />
              <div className="text-sm font-semibold text-[var(--foreground)]">
                활성 Swarm 실행이 없습니다
              </div>
              <p className="text-xs text-[var(--muted-foreground)] max-w-lg mx-auto leading-relaxed">
                대화 화면의 입력창이나 토론실 구현 계획에서 Swarm 모드로 작업을 시작하면 자율 편성
                에이전트 로스터, 실시간 작업 스트림, 공유 보드(#seq)가 이곳에 표시됩니다.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onBackToConversation}
                  className={`${TW_BTN_SECONDARY} cursor-pointer`}
                >
                  <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>대화 스레드로 이동</span>
                </button>
              </div>
            </div>

            {swarmHistory.length > 0 ? (
              <div className="space-y-2">
                <div className="font-mono text-[11px] font-semibold text-[var(--muted-foreground)] px-1">
                  최근 Swarm 실행 기록 ({swarmHistory.length})
                </div>
                <div className="divide-y divide-[var(--border)]/60">
                  {swarmHistory.map((item) => (
                    <button
                      key={item.swarmRunId}
                      type="button"
                      onClick={() => {
                        onSelectSwarmRun(item.swarmRunId);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-2 py-2.5 text-left text-xs transition-colors duration-150 hover:bg-[var(--sidebar)] rounded-xl"
                    >
                      <span className="truncate font-medium text-[var(--foreground)]">
                        {item.title}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)] shrink-0 tabular-nums">
                        {isSwarmRunCompletedState(item.state) ? 'COMPLETED' : item.state} · 에이전트 {item.members.length} · 보드 #{item.messages.length}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          /* 2) Antigravity-Inspired Full-Width 2-Pane Split Workspace */
          <>
            {isRunCompleted ? (
              <FlowCompletionBanner
                testId="swarm-flow-completed-banner"
                mode="swarm"
                metricsLabel={`에이전트 ${String(waitingMembers.length)}/${String(serverSwarm.members.length)} COMPLETED · 턴 ${String(serverSwarm.totalTurnsUsed)}/${String(serverSwarm.maxTotalTurns)} · 총 소요 ${elapsedFormatted}`}
                deliverableAuthor={completedBoardSummary?.author}
                deliverableSeq={completedBoardSummary?.sequence}
                deliverableSummary={completedBoardSummary?.summaryText}
                onInspectDeliverable={() => {
                  setSurfaceTab('board');
                }}
                inspectButtonLabel="공유 보드 전체 보기"
                onOpenConversation={onBackToConversation}
              />
            ) : null}
          <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)] gap-6 items-stretch">
            {/* Left Pane: Frameless Roster & Live State Groups */}
            <aside
              aria-label="Swarm Roster Overview"
              className="space-y-4 lg:border-r lg:border-[var(--border)]/60 lg:pr-5"
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-[var(--foreground)]">
                  에이전트 로스터 ({serverSwarm.members.length})
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  턴 {serverSwarm.totalTurnsUsed}/{serverSwarm.maxTotalTurns}
                </span>
              </div>

              {renderRosterGroup('ACTIVE / WORKING', workingMembers)}
              {renderRosterGroup(
                isRunCompleted ? 'COMPLETED' : 'WAITING · 0-token idle',
                waitingMembers,
              )}
              {renderRosterGroup('종료된 에이전트', endedMembers)}

              {serverSwarm.members.length === 0 ? (
                <div className="px-2 py-6 text-xs text-[var(--muted-foreground)] font-mono">
                  아직 배정된 에이전트가 없습니다.
                </div>
              ) : null}
            </aside>

            {/* Right Pane: Segmented Live Surface */}
            <div className="flex flex-col min-w-0 min-h-0 gap-4">
              <div
                role="group"
                aria-label="Swarm 작업 화면 전환"
                className="flex flex-wrap items-center gap-1 border-b border-[var(--border)]/70 pb-2.5"
              >
                {(
                  [
                    { id: 'stream', label: '실시간 작업 스트림' },
                    { id: 'board', label: `공유 보드 · Board (${String(serverSwarm.messages.length)})` },
                    { id: 'members', label: `로스터 · Members (${String(serverSwarm.members.length)})` },
                    { id: 'graph', label: '협업 토폴로지 · Graph' },
                  ] as const
                ).map((tab) => {
                  const isActive = surfaceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setSurfaceTab(tab.id);
                      }}
                      className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                        isActive
                          ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 hover:text-[var(--foreground)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Surface 1: Live Agent Execution Stream */}
              {surfaceTab === 'stream' ? (
                <div className="flex flex-1 min-h-0 flex-col gap-3">
                  <SwarmMemberStreamSurface
                    swarm={serverSwarm}
                    activeMember={activeMember}
                    memberStream={memberStream}
                    agentSlots={agentSlots}
                    approvalMode={approvalMode}
                    isRunAborted={isRunAborted}
                    isRunCompleted={isRunCompleted}
                    isPaused={isPaused}
                  />
                </div>
              ) : null}

              {/* Surface 2: Shared Board (#seq) with Collapsible Long Messages */}
              {surfaceTab === 'board' ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-48">
                      <SearchIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={boardSearch}
                        onChange={(event) => {
                          setBoardSearch(event.target.value);
                        }}
                        placeholder="메시지, @멘션, #seq 검색"
                        aria-label="Search swarm board"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 py-1.5 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
                      />
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted-foreground)] select-none">
                      <input
                        type="checkbox"
                        checked={unreadOnly}
                        onChange={(event) => {
                          setUnreadOnly(event.target.checked);
                        }}
                        className="accent-[var(--foreground)]"
                      />
                      <span>미확인만 보기</span>
                    </label>
                  </div>

                  {filteredPosts.length === 0 ? (
                    <div className="rounded-2xl bg-[var(--sidebar)]/40 px-5 py-10 text-center text-xs text-[var(--muted-foreground)] font-mono">
                      표시할 공유 보드 메시지가 없습니다.
                    </div>
                  ) : (
                    <div
                      data-testid="swarm-board-message-list"
                      className="max-h-[28rem] overflow-y-auto codex-scroll divide-y divide-[var(--border)]/60 pr-1"
                    >
                      {filteredPosts.map((msg) => {
                        const isLong = msg.body.length > LONG_BOARD_MESSAGE_THRESHOLD;
                        const isExpanded = expandedMsgIds[msg.messageId] === true;
                        const isUnread = msg.sequence > serverSwarm.committedSeenWatermark;
                        const recipientSummary = msg.mentionsAll
                          ? '@all'
                          : msg.recipients.length > 0
                            ? msg.recipients.map((r) => `@${r}`).join(', ')
                            : 'board';

                        return (
                          <article
                            key={msg.messageId}
                            data-testid={`swarm-board-msg-${String(msg.sequence)}`}
                            data-expanded={isLong ? (isExpanded ? 'true' : 'false') : 'true'}
                            className="py-3 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-semibold text-[var(--foreground)] tabular-nums">
                                  #{msg.sequence}
                                </span>
                                <span className="font-semibold text-[var(--foreground)]">
                                  @{msg.authorRosterName}
                                </span>
                                <ArrowRightIcon className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" />
                                <span className="text-[var(--link)]">{recipientSummary}</span>
                                {isUnread ? (
                                  <span className="rounded-full bg-[var(--link-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--link)]">
                                    NEW
                                  </span>
                                ) : null}
                              </div>

                              <span className="text-[var(--muted-foreground)] tabular-nums">
                                {formatTimeMs(msg.submittedAtMs)}
                              </span>
                            </div>

                            <div
                              className={`whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)] ${
                                isLong && !isExpanded ? 'line-clamp-4' : ''
                              }`}
                            >
                              {msg.body}
                            </div>

                            {isLong ? (
                              <button
                                type="button"
                                data-testid={`swarm-board-msg-toggle-${String(msg.sequence)}`}
                                aria-expanded={isExpanded}
                                onClick={() => {
                                  setExpandedMsgIds((prev) => ({
                                    ...prev,
                                    [msg.messageId]: !isExpanded,
                                  }));
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--link)] transition-colors duration-150 hover:bg-[var(--link-soft)]"
                              >
                                <span>
                                  {isExpanded
                                    ? '접기'
                                    : `전체 지시문 펼치기 (${msg.body.length.toLocaleString()}자)`}
                                </span>
                                <ChevronDownIcon
                                  className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {/* Bottom @mention Board Composer */}
                  <form
                    onSubmit={(event) => {
                      void handleBoardSubmit(event);
                    }}
                    className="space-y-2 border-t border-[var(--border)]/60 pt-3"
                  >
                    {serverSwarm.members.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[11px] font-mono text-[var(--muted-foreground)] pr-1">
                          멘션:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftMessage((prev) =>
                              prev.includes('@all') ? prev : `@all ${prev}`.trimStart(),
                            );
                          }}
                          className="cursor-pointer rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)] hover:opacity-85"
                        >
                          @all
                        </button>
                        {serverSwarm.members.map((m) => (
                          <button
                            key={`mention-${m.memberId}`}
                            type="button"
                            onClick={() => {
                              const tag = `@${m.rosterName}`;
                              setDraftMessage((prev) =>
                                prev.includes(tag) ? prev : `${tag} ${prev}`.trimStart(),
                              );
                            }}
                            className="cursor-pointer rounded-lg bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                          >
                            @{m.rosterName}
                          </button>
                        ))}
                      </div>
                    ) : null}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftMessage}
                        disabled={mutationsLocked || isPosting}
                        onChange={(event) => {
                          setDraftMessage(event.target.value);
                        }}
                        placeholder="@coordinator 또는 @worker에게 보드 메시지 전송..."
                        aria-label="Post board message"
                        className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={mutationsLocked || isPosting || draftMessage.trim().length === 0}
                        className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
                      >
                        <span>{isPosting ? '전송 중...' : '게시'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}

              {/* Surface 3: Detailed Members Table & Verdicts */}
              {surfaceTab === 'members' ? (
                <div className="space-y-4">
                  <div className="divide-y divide-[var(--border)]/60">
                    {serverSwarm.members.map((member) => {
                      const displayState = resolveSwarmMemberDisplayState(
                        member.memberState,
                        isRunCompleted,
                      );
                      const canSwitch =
                        !mutationsLocked &&
                        !isRunCompleted &&
                        allowedProfiles.length > 0 &&
                        (member.memberState === 'WAITING' ||
                          member.memberState === 'SUSPENDED_QUOTA');
                      return (
                        <div
                          key={`detail-${member.memberId}`}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${memberStateDotClass(member.memberState, isRunCompleted)}`}
                                aria-hidden="true"
                              />
                              <span className="font-mono font-semibold text-[var(--foreground)]">
                                @{member.rosterName}
                              </span>
                              <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                                {roleDisplayLabel(member.roleKind)}
                              </span>
                              <span
                                className={`rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-semibold ${memberStatePillClass(member.memberState, isRunCompleted)}`}
                              >
                                {displayState}
                              </span>
                            </div>
                            <div className="pl-4 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              {member.modelLabel} · {member.workspaceMode} · seen #
                              {member.committedSeenSeq} · turns {member.turnsUsed}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {canSwitch ? (
                              <select
                                aria-label={`Detail switch model for @${member.rosterName}`}
                                value={member.profileId}
                                disabled={switchingMemberId === member.memberId}
                                onChange={(event) => {
                                  void handleModelChange(member.memberId, event.target.value);
                                }}
                                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 font-mono text-[11px] text-[var(--foreground)]"
                              >
                                {allowedProfiles.map((prof) => (
                                  <option key={prof.profileId} value={prof.profileId}>
                                    {prof.displayName}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                focusMember(member.memberId);
                                onSelectMember(member);
                                setSurfaceTab('stream');
                              }}
                              className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)]"
                            >
                              스트림 보기
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {serverSwarm.verdicts.length > 0 ? (
                    <div className="border-t border-[var(--border)]/60 pt-3 space-y-2">
                      <div className="font-mono text-[11px] font-semibold text-[var(--muted-foreground)]">
                        검증 판정 ({serverSwarm.verdicts.length})
                      </div>
                      <div className="divide-y divide-[var(--border)]/50">
                        {serverSwarm.verdicts.map((verdict) => {
                          const verifier = serverSwarm.members.find(
                            (m) => m.memberId === verdict.verifierMemberId,
                          );
                          return (
                            <div key={verdict.verdictId} className="py-2 space-y-0.5 text-xs">
                              <div className="flex items-center gap-2 font-mono text-[11px]">
                                <span className="font-semibold text-[var(--foreground)]">
                                  @{verifier?.rosterName ?? verdict.verifierMemberId.slice(0, 8)}
                                </span>
                                <span
                                  className={
                                    verdict.outcome === 'ACCEPTED'
                                      ? 'rounded-lg bg-[var(--success-soft)] px-1.5 py-0.5 font-semibold text-[var(--success)]'
                                      : 'rounded-lg bg-[var(--error-soft)] px-1.5 py-0.5 font-semibold text-[var(--error)]'
                                  }
                                >
                                  {verdict.outcome}
                                </span>
                              </div>
                              <p className="text-xs text-[var(--muted-foreground)]">
                                {verdict.rationale}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Surface 4: Collaboration Topology Graph */}
              {surfaceTab === 'graph' ? renderGraphSurface() : null}
            </div>
          </div>
          </>
        )}
      </motion.div>
    </section>
  );
}
