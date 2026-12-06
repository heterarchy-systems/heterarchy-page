import { memo, useEffect, useRef, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { MarkdownContent } from '../common/MarkdownContent';
import { sanitizeLiveStreamPreview } from '../common/liveStreamPreview';
import {
  extractSwarmUserDecision,
  stripSwarmUserDecisionFence,
} from '../common/swarmUserDecisionUtils';
import { ChatMessageBody } from './ChatMessageBody';
import { StreamCatchupRenderer } from './StreamCatchupRenderer';
import { SwarmUserDecisionCard } from './SwarmUserDecisionCard';
import { swarmProgressStateLabelKey } from '../common/swarmStateLabels';
import type {
  ActiveThreadView,
  ChatLiveStatusView,
  ChatOrchestrationAgentView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  ThreadMicroAction,
} from '../types/uiModels';


/** On a completed card, idle or last-active agents have finished their part of the flow. */
function isAgentDone(status: ChatOrchestrationAgentView['status'], cardState: ChatOrchestrationCardView['state']): boolean {
  return status === 'DONE' || (cardState === 'COMPLETED' && (status === 'WAITING' || status === 'ACTIVE'));
}

/** Label key for an agent tile; every agent status maps to a translated label, never the raw code. */
function agentStatusLabelKey(
  status: ChatOrchestrationAgentView['status'],
  cardState: ChatOrchestrationCardView['state'],
):
  | 'chat.card.agentStatus.stopped'
  | 'chat.card.agentStatus.completed'
  | 'chat.card.agentStatus.done'
  | 'chat.card.agentStatus.working'
  | 'chat.card.agentStatus.waiting'
  | 'chat.card.agentStatus.failed'
  | 'chat.card.agentStatus.unknown' {
  if (status === 'FAILED') return 'chat.card.agentStatus.failed';
  if (status === 'UNKNOWN') return 'chat.card.agentStatus.unknown';
  if (isAgentDone(status, cardState)) {
    return cardState === 'COMPLETED' ? 'chat.card.agentStatus.completed' : 'chat.card.agentStatus.done';
  }
  if (cardState === 'ABORTED') return 'chat.card.agentStatus.stopped';
  return status === 'ACTIVE' ? 'chat.card.agentStatus.working' : 'chat.card.agentStatus.waiting';
}

export interface ActiveThreadStreamProps {
  readonly thread: ActiveThreadView;
  readonly onOpenFileDiff: (filePath: string) => void;
  readonly onOpenDagTab: () => void;
  readonly onOpenSwarmTab: () => void;
  readonly onOpenDagStudioForRun?: ((goalOrRunId: string) => void) | undefined;
  readonly onOpenSwarmStudioForRun?: ((swarmRunId: string) => void) | undefined;
  readonly onShutdownDagRun?: ((dagRunId: string) => void) | undefined;
  readonly onShutdownSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly onSubmitSwarmUserDecision?: ((formattedMessage: string) => void | Promise<void>) | undefined;
}

function renderMicroAction(
  action: ThreadMicroAction,
  onOpenFileDiff: (filePath: string) => void,
  t: TFunction,
): ReactElement {
  switch (action.kind) {
    case 'thought':
      return <div key={action.id}>{action.label}</div>;
    case 'skill':
      return (
        <div key={action.id}>
          {t('chat.loadedSkill')} <span className="font-mono text-[var(--foreground)]">{action.skillId}</span>
        </div>
      );
    case 'explored':
      return <div key={action.id}>{t('chat.exploredFiles', { count: action.fileCount })}</div>;
    case 'edited':
      return (
        <div key={action.id} className="flex items-center gap-1.5 flex-wrap">
          <span>{t('chat.edited')}</span>
          <button
            type="button"
            onClick={() => {
              onOpenFileDiff(action.filePath);
            }}
            className="text-[var(--link)] hover:underline font-mono"
          >
            {action.filePath}
          </button>
          <span className="text-[var(--success)] font-mono tabular-nums">+{action.addedLines}</span>
          <span className="text-[var(--error)] font-mono tabular-nums">-{action.deletedLines}</span>
        </div>
      );
  }
}

function formatChatMeta(message: ChatTurnMessageView): string {
  const parts: string[] = [];
  if (message.modelLabel !== undefined && message.modelLabel.length > 0) {
    parts.push(message.modelLabel);
  }
  if (message.effectLabel !== undefined && message.effectLabel.length > 0) {
    parts.push(message.effectLabel);
  }
  if (message.fastMode === true) {
    parts.push('Fast Mode');
  }
  if (message.latencyMs !== undefined) {
    parts.push(`${String(Math.round(message.latencyMs))}ms`);
  }
  return parts.join(' · ');
}

function ChatOrchestrationCard({
  card,
  onOpenDagTab,
  onOpenSwarmTab,
  onOpenDagStudioForRun,
  onOpenSwarmStudioForRun,
  onShutdownDagRun,
  onShutdownSwarmRun,
}: {
  readonly card: ChatOrchestrationCardView;
  readonly onOpenDagTab: () => void;
  readonly onOpenSwarmTab: () => void;
  readonly onOpenDagStudioForRun?: ((goalOrRunId: string) => void) | undefined;
  readonly onOpenSwarmStudioForRun?: ((swarmRunId: string) => void) | undefined;
  readonly onShutdownDagRun?: ((dagRunId: string) => void) | undefined;
  readonly onShutdownSwarmRun?: ((swarmRunId: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const isDag = card.mode === 'dag';
  const isAborted = card.state === 'ABORTED';
  const isCompletedCard = card.state === 'COMPLETED';
  const isActiveRun = card.state === 'ACTIVE';
  const doneCount = card.agents.filter((a) => isAgentDone(a.status, card.state)).length;
  const activeCount = card.agents.filter((a) => a.status === 'ACTIVE').length;
  const statusLabel = {
    ACTIVE: t('chat.card.active', { active: activeCount, done: doneCount }),
    COMPLETED: t('chat.card.completed', { done: doneCount, total: card.agentCount }),
    NEEDS_DECISION: t('chat.card.needsDecision'),
    HOLD: t('chat.card.hold'),
    ABORTED: t('chat.card.aborted'),
    FAILED: t('chat.card.failed', { done: doneCount, total: card.agentCount }),
    UNKNOWN: t('chat.card.unknown'),
  }[card.state];
  const isWarningCard = card.state === 'NEEDS_DECISION' || card.state === 'HOLD';

  return (
    <div
      data-testid="chat-orchestration-card"
      data-mode={card.mode}
      data-status={card.state}
      className="mt-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-3 shadow-sm"
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--card-border)]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={
              isDag
                ? 'px-2 py-0.5 rounded-md bg-[var(--link-soft)] font-mono text-[10px] font-bold text-[var(--link)]'
                : 'px-2 py-0.5 rounded-md bg-[#8b5cf6]/12 font-mono text-[10px] font-bold text-[#6d28d9]'
            }
          >
            {isDag ? 'FORGE DAG NODE' : 'SWARM COLLABORATION'}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-semibold text-[var(--foreground)]">
            {t('chat.card.agentsDeployed', { count: card.agentCount, topology: t(card.topologyLabelKey) })}
          </span>
        </div>

        <span
          className={
            card.state === 'FAILED' || card.state === 'UNKNOWN' || isAborted
              ? 'px-2 py-0.5 rounded-full bg-[var(--error)]/12 font-mono text-[10px] font-semibold text-[var(--error)]'
              : isWarningCard
                ? 'px-2 py-0.5 rounded-full bg-[var(--warning-soft)] font-mono text-[10px] font-semibold text-[var(--warning)]'
                : 'px-2 py-0.5 rounded-full bg-[var(--success)]/12 font-mono text-[10px] font-semibold text-[var(--success)] inline-flex items-center gap-1.5'
          }
        >
          {isActiveRun ? (
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse" />
          ) : null}
          <span>
            {statusLabel}
          </span>
        </span>
      </div>

      {/* Agent Roster / Stage Execution Grid */}
      <div
        data-testid="chat-orchestration-agent-grid"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2"
      >
        {card.agents.map((agent) => {
          const isDone = isAgentDone(agent.status, card.state);
          const isActive = agent.status === 'ACTIVE' && !isAborted && !isCompletedCard;
          return (
            <div
              key={agent.agentId}
              className={
                isActive
                  ? 'rounded-xl border border-[var(--link)]/45 bg-[var(--link-soft)]/35 px-3 py-2 space-y-1'
                  : 'rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 space-y-1'
              }
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-xs font-bold text-[var(--foreground)] truncate">
                    {agent.handle}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] font-mono text-[9px] text-[var(--muted-foreground)] shrink-0">
                    {agent.roleBadge}
                  </span>
                </div>
                <span
                  className={
                    isDone
                      ? 'text-[11px] font-semibold text-[var(--success)] shrink-0'
                      : isActive
                        ? 'text-[11px] font-semibold text-[var(--link)] shrink-0'
                        : 'text-[11px] text-[var(--muted-foreground)] shrink-0'
                  }
                >
                  {t(agentStatusLabelKey(agent.status, card.state))}
                </span>
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)] leading-snug line-clamp-2">
                <span className="font-mono text-[10px] text-[var(--foreground)]/80 mr-1">
                  [{agent.stageLabel}]
                </span>
                {agent.objective}
              </div>
              {agent.detail === undefined ? null : (
                <p className="break-words text-xs text-[var(--muted-foreground)]">{agent.detail}</p>
              )}
              {agent.output === undefined || agent.output.length === 0 ? null : (
                <pre
                  data-testid="native-snapshot-output"
                  className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-[var(--foreground)]"
                >
                  {agent.output}
                </pre>
              )}
            </div>
          );
        })}
      </div>

      {/* Swarm Shared Message Board Preview (only in Swarm Mode) */}
      {!isDag && card.boardPreview !== undefined && card.boardPreview.length > 0 ? (
        <div
          data-testid="chat-orchestration-board-preview"
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
            <span className="font-semibold text-[var(--foreground)]">
              {t('chat.card.boardTitle')}
            </span>
            <span>{t('chat.card.boardCount', { count: card.boardPreview.length })}</span>
          </div>
          <div className="space-y-1">
            {card.boardPreview.map((post) => (
              <div
                key={post.sequence}
                className="text-[11px] leading-snug text-[var(--muted-foreground)] font-mono truncate"
              >
                <span className="text-[var(--foreground)] font-bold">
                  #{post.sequence} @{post.author}
                </span>{' '}
                <span className="text-[var(--link)]">-&gt; {post.target}</span>:{' '}
                <span className="font-sans text-[var(--foreground)]/90">{post.text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Card Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          {isDag ? (
            <button
              type="button"
              data-testid="chat-card-open-dag-studio"
              onClick={() => {
                if (onOpenDagStudioForRun !== undefined) {
                  onOpenDagStudioForRun(card.goalId ?? card.runId);
                } else {
                  onOpenDagTab();
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold hover:opacity-90 transition-opacity duration-150"
            >
              {t('chat.card.openDagStudio')}
            </button>
          ) : (
            <button
              type="button"
              data-testid="chat-card-open-swarm-studio"
              onClick={() => {
                if (onOpenSwarmStudioForRun !== undefined) {
                  onOpenSwarmStudioForRun(card.runId);
                } else {
                  onOpenSwarmTab();
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold hover:opacity-90 transition-opacity duration-150"
            >
              {t('chat.card.openSwarmStudio')}
            </button>
          )}

          <button
            type="button"
            data-testid="chat-card-open-right-pane"
            onClick={() => {
              if (isDag) {
                onOpenDagTab();
              } else {
                onOpenSwarmTab();
              }
            }}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150"
          >
            {t('chat.card.openRightPane', { tab: isDag ? 'Plan / DAG' : 'Swarm · Live' })}
          </button>
        </div>

        {isActiveRun && (isDag ? onShutdownDagRun !== undefined : onShutdownSwarmRun !== undefined) ? (
          <button
            type="button"
            data-testid="chat-card-shutdown-run"
            onClick={() => {
              if (isDag) {
                onShutdownDagRun?.(card.runId);
              } else {
                onShutdownSwarmRun?.(card.runId);
              }
            }}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-xs font-semibold hover:opacity-90 transition-opacity duration-150"
          >
            {t(isDag ? 'chat.card.stopHybrid' : 'chat.card.stopSwarm')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AssistantExecutionMetaDetails({
  reasoningSummary,
  executionEvents,
}: {
  readonly reasoningSummary: string | undefined;
  readonly executionEvents: ChatTurnMessageView['executionEvents'];
}): ReactElement | null {
  const { t } = useTranslation();
  const hasReasoning = reasoningSummary !== undefined && reasoningSummary.length > 0;
  const hasEvents = executionEvents !== undefined && executionEvents.length > 0;
  if (!hasReasoning && !hasEvents) {
    return null;
  }
  return (
    <>
      {hasReasoning ? (
        <details data-testid="cli-reasoning-summary" className="text-xs text-[var(--muted-foreground)]">
          <summary className="cursor-pointer font-medium">{t('chat.reasoningSummary')}</summary>
          <p className="mt-1 whitespace-pre-wrap leading-relaxed">{reasoningSummary}</p>
        </details>
      ) : null}
      {hasEvents ? (
        <details data-testid="cli-event-summary" className="text-xs text-[var(--muted-foreground)]">
          <summary className="cursor-pointer font-medium">
            {t('chat.cliEvents', { count: executionEvents.length })}
          </summary>
          <ol className="mt-1 space-y-0.5 font-mono">
            {executionEvents.map((event) => (
              <li key={event.sequence}>
                #{String(event.sequence)} {event.label}
                {event.status === null ? '' : ` · ${event.status}`}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </>
  );
}

function AssistantChatBubble({
  message,
  isLatestAssistant,
  awaitingReply,
  onOpenDagTab,
  onOpenSwarmTab,
  onOpenDagStudioForRun,
  onOpenSwarmStudioForRun,
  onShutdownDagRun,
  onShutdownSwarmRun,
  onSubmitSwarmUserDecision,
}: {
  readonly message: ChatTurnMessageView;
  readonly isLatestAssistant: boolean;
  readonly awaitingReply: boolean;
  readonly onOpenDagTab: () => void;
  readonly onOpenSwarmTab: () => void;
  readonly onOpenDagStudioForRun?: ((goalOrRunId: string) => void) | undefined;
  readonly onOpenSwarmStudioForRun?: ((swarmRunId: string) => void) | undefined;
  readonly onShutdownDagRun?: ((dagRunId: string) => void) | undefined;
  readonly onShutdownSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly onSubmitSwarmUserDecision?: ((formattedMessage: string) => void | Promise<void>) | undefined;
}): ReactElement {
  const meta = formatChatMeta(message);
  const userDecision =
    isLatestAssistant && !awaitingReply && onSubmitSwarmUserDecision !== undefined
      ? extractSwarmUserDecision(message.content)
      : null;
  const renderedContent =
    userDecision !== null ? stripSwarmUserDecisionFence(message.content) : message.content;
  const showExecStatus =
    message.executionStatus !== undefined || message.executionStatusLabel !== undefined;
  const statusLine = `${message.executionStatusLabel ?? `CLI ${(message.executionStatus ?? 'unknown').toUpperCase()}`}${message.executionErrorCode !== undefined ? ` · ${message.executionErrorCode}` : ''}`;
  return (
    <div data-testid="chat-bubble-assistant" className="max-w-[94%] space-y-1.5">
      {message.speakerLabel !== undefined ? (
        <p data-testid="chat-assistant-speaker" className="font-mono text-xs font-semibold text-[var(--muted-foreground)]">
          {message.speakerLabel}
        </p>
      ) : null}
      {showExecStatus ? (
        <p data-testid="cli-execution-status" data-status={message.executionStatus ?? 'failed'} className="font-mono text-[11px] text-[var(--muted-foreground)]">
          {statusLine}
        </p>
      ) : null}
      {renderedContent.length > 0 ? <MarkdownContent text={renderedContent} /> : null}
      {userDecision !== null && onSubmitSwarmUserDecision !== undefined ? (
        <SwarmUserDecisionCard payload={userDecision} onSubmitDecision={onSubmitSwarmUserDecision} />
      ) : null}
      <AssistantExecutionMetaDetails
        reasoningSummary={message.reasoningSummary}
        executionEvents={message.executionEvents}
      />
      {message.orchestrationCard !== undefined ? (
        <ChatOrchestrationCard
          card={message.orchestrationCard}
          onOpenDagTab={onOpenDagTab}
          onOpenSwarmTab={onOpenSwarmTab}
          onOpenDagStudioForRun={onOpenDagStudioForRun}
          onOpenSwarmStudioForRun={onOpenSwarmStudioForRun}
          onShutdownDagRun={onShutdownDagRun}
          onShutdownSwarmRun={onShutdownSwarmRun}
        />
      ) : null}
      {meta.length > 0 ? (
        <p className="text-[11px] text-[var(--muted-foreground)] font-mono">{meta}</p>
      ) : null}
    </div>
  );
}

function ChatBubble(props: {
  readonly message: ChatTurnMessageView;
  readonly isLatestAssistant: boolean;
  readonly awaitingReply: boolean;
  readonly onOpenDagTab: () => void;
  readonly onOpenSwarmTab: () => void;
  readonly onOpenDagStudioForRun?: ((goalOrRunId: string) => void) | undefined;
  readonly onOpenSwarmStudioForRun?: ((swarmRunId: string) => void) | undefined;
  readonly onShutdownDagRun?: ((dagRunId: string) => void) | undefined;
  readonly onShutdownSwarmRun?: ((swarmRunId: string) => void) | undefined;
  readonly onSubmitSwarmUserDecision?: ((formattedMessage: string) => void | Promise<void>) | undefined;
}): ReactElement {
  const { message } = props;
  if (message.role !== 'user') {
    return <AssistantChatBubble {...props} />;
  }
  const attached = message.attachedSkillIds ?? [];
  return (
    <div
      data-testid="chat-bubble-user"
      className="ml-auto max-w-[82%] rounded-2xl bg-[var(--secondary)] px-4 py-3 text-sm leading-relaxed text-[var(--foreground)] select-text space-y-1.5"
    >
      {message.executionModeBadge !== undefined && message.executionModeBadge.length > 0 ? (
        <div>
          <span
            data-testid="chat-user-mode-badge"
            className="inline-block px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--card-border)] font-mono text-[10px] font-semibold text-[var(--foreground)]"
          >
            {message.executionModeBadge}
          </span>
        </div>
      ) : null}
      {attached.length > 0 ? (
        <div className="font-mono text-xs text-[var(--link)]">
          {attached.map((id) => `$${id}`).join(' ')}
        </div>
      ) : null}
      <ChatMessageBody content={message.content} />
      {message.orchestrationCard !== undefined ? (
        <ChatOrchestrationCard
          card={message.orchestrationCard}
          onOpenDagTab={props.onOpenDagTab}
          onOpenSwarmTab={props.onOpenSwarmTab}
          onOpenDagStudioForRun={props.onOpenDagStudioForRun}
          onOpenSwarmStudioForRun={props.onOpenSwarmStudioForRun}
          onShutdownDagRun={props.onShutdownDagRun}
          onShutdownSwarmRun={props.onShutdownSwarmRun}
        />
      ) : null}
    </div>
  );
}

function ThinkingIndicator({
  liveStatus,
}: {
  readonly liveStatus?: ChatLiveStatusView | null | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const livePreview = sanitizeLiveStreamPreview(liveStatus?.textPreview);
  return (
    <div role="status" aria-live="polite" data-testid="chat-thinking" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted-foreground)]">
        <span className="inline-flex items-center gap-1" aria-hidden="true">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse" />
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse [animation-delay:150ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse [animation-delay:300ms]" />
        </span>
        <span>{t('chat.generating')}</span>
        {liveStatus !== undefined && liveStatus !== null && liveStatus.actionLabel.length > 0 ? (
          <span className="font-mono text-xs text-[var(--foreground)]/80">
            · {liveStatus.actionLabel}
            {liveStatus.detail !== null && liveStatus.detail.length > 0 ? ` (${liveStatus.detail})` : ''}
          </span>
        ) : null}
      </div>
      {livePreview.proseText !== null ? (
        <div className="max-w-[94%]">
          <MarkdownContent
            text={livePreview.proseText}
            showTailCaret={!livePreview.isGeneratingArtifact}
          />
        </div>
      ) : null}
    </div>
  );
}

function InlineThreadProgressFooter({
  progress,
  onOpenDagTab,
  onOpenSwarmTab,
}: {
  readonly progress: NonNullable<ActiveThreadView['inlineProgress']>;
  readonly onOpenDagTab: () => void;
  readonly onOpenSwarmTab: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const isFlowDone =
    progress.swarmState === 'COMPLETED' ||
    progress.swarmState === 'SETTLED' ||
    progress.swarmState === 'CANDIDATE_READY';
  const isNeedsDecision = progress.swarmState === 'NEEDS_DECISION';
  const isHold = progress.swarmState === 'HOLD';
  const titleText = isFlowDone
    ? t('chat.progress.allDone', { done: progress.completedSteps, total: progress.totalSteps })
    : isNeedsDecision
      ? t('chat.progress.needsDecision')
      : isHold
        ? t('chat.progress.hold')
        : t('chat.progress.step', { done: progress.completedSteps, total: progress.totalSteps });
  const detailText =
    progress.swarmState !== null
      ? t('chat.progress.swarm', { state: t(swarmProgressStateLabelKey(progress.swarmState)), workers: progress.activeWorkers, verifiers: progress.activeVerifiers })
      : t('chat.progress.dagAvailable');
  const dotClass = isFlowDone
    ? 'bg-[var(--success)]'
    : isNeedsDecision || isHold
      ? 'bg-[var(--warning)]'
      : 'bg-[var(--link)]';

  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
          aria-hidden="true"
        />
        <span className="font-medium text-[var(--foreground)] shrink-0">{titleText}</span>
        <span className="text-[var(--muted-foreground)] break-words">{detailText}</span>
      </div>

      <div className="flex items-center gap-2 text-xs shrink-0">
        <button
          type="button"
          onClick={onOpenDagTab}
          className="text-[var(--link)] hover:underline font-medium"
        >
          {t('chat.progress.viewDag')}
        </button>
        <span className="text-[var(--muted-foreground)]" aria-hidden="true">
          /
        </span>
        <button
          type="button"
          onClick={onOpenSwarmTab}
          className="text-[var(--link)] hover:underline font-medium"
        >
          {t('chat.progress.viewSwarm')}
        </button>
      </div>
    </div>
  );
}

/** Pure borderless Codex active thread stream with micro-action rows, orchestration cards, and catch-up stream. */
function ActiveThreadStreamImpl({
  thread,
  onOpenFileDiff,
  onOpenDagTab,
  onOpenSwarmTab,
  onOpenDagStudioForRun,
  onOpenSwarmStudioForRun,
  onShutdownDagRun,
  onShutdownSwarmRun,
  onSubmitSwarmUserDecision,
}: ActiveThreadStreamProps): ReactElement {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLElement | null>(null);
  const chatMessages = thread.messages;
  const isConversational = chatMessages !== undefined && chatMessages.length > 0;
  const messageCount = chatMessages?.length ?? 0;
  const awaitingReply = thread.awaitingReply === true;
  let lastAssistantIndex = -1;
  if (chatMessages !== undefined) {
    for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
      if (chatMessages[i]?.role === 'assistant') {
        lastAssistantIndex = i;
        break;
      }
    }
  }

  useEffect(() => {
    const node = scrollRef.current;
    if (node !== null && isConversational) {
      node.scrollTop = node.scrollHeight;
    }
  }, [isConversational, messageCount, awaitingReply]);

  const hideEmptyStream =
    isConversational && thread.stream.text.length === 0 && !thread.stream.isStreaming;

  return (
    <section
      ref={scrollRef}
      aria-label={t('chat.streamAria')}
      className="flex-1 overflow-y-auto codex-scroll px-8 py-6"
    >
      <div className="w-full max-w-6xl 2xl:max-w-7xl mx-auto space-y-5">
        {isConversational ? (
          <div className="space-y-4" data-testid="chat-conversation">
            {chatMessages.map((message, index) => (
              <ChatBubble
                key={message.id}
                message={message}
                isLatestAssistant={index === lastAssistantIndex}
                awaitingReply={awaitingReply}
                onOpenDagTab={onOpenDagTab}
                onOpenSwarmTab={onOpenSwarmTab}
                onOpenDagStudioForRun={onOpenDagStudioForRun}
                onOpenSwarmStudioForRun={onOpenSwarmStudioForRun}
                onShutdownDagRun={onShutdownDagRun}
                onShutdownSwarmRun={onShutdownSwarmRun}
                onSubmitSwarmUserDecision={onSubmitSwarmUserDecision}
              />
            ))}
            {awaitingReply ? <ThinkingIndicator liveStatus={thread.liveChatStatus} /> : null}
          </div>
        ) : (
          <div className="ml-auto max-w-[82%] rounded-2xl bg-[var(--secondary)] px-4 py-3 text-sm leading-relaxed text-[var(--foreground)] select-text space-y-1.5">
            {thread.attachedSkillIds.length > 0 ? (
              <div className="font-mono text-xs text-[var(--link)]">
                {thread.attachedSkillIds.map((id) => `$${id}`).join(' ')}
              </div>
            ) : null}
            <ChatMessageBody content={thread.promptText} />
          </div>
        )}

        <div className="space-y-3.5">
          {!isConversational && thread.assistantIntro.length > 0 ? (
            <MarkdownContent text={thread.assistantIntro} />
          ) : null}

          {thread.microActions.length > 0 ? (
            <div className="space-y-1 text-xs text-[var(--muted-foreground)] pl-0.5">
              {thread.microActions.map((action) => renderMicroAction(action, onOpenFileDiff, t))}
            </div>
          ) : null}

          {hideEmptyStream ? null : (
            <StreamCatchupRenderer
              streamKey={thread.stream.streamKey}
              text={thread.stream.text}
              offset={thread.stream.offset}
              isCompleted={thread.stream.isCompleted}
              isStreaming={thread.stream.isStreaming}
              statusLabel={thread.stream.statusLabel}
              errorMessage={thread.stream.errorMessage}
            />
          )}

          {thread.inlineProgress !== null ? (
            <InlineThreadProgressFooter
              progress={thread.inlineProgress}
              onOpenDagTab={onOpenDagTab}
              onOpenSwarmTab={onOpenSwarmTab}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}

export const ActiveThreadStream = memo(ActiveThreadStreamImpl);
