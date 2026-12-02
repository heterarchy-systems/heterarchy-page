import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TerminalIcon } from '../icons/MonolineIcons';
import { NodeDispatchedPromptPane } from './NodeDispatchedPromptPane';
import type { NodeDispatchedPromptView } from './nodeDispatchedPrompt';
import { StreamCatchupRenderer } from './StreamCatchupRenderer';
import { SubagentActivitySplitView } from './SubagentActivitySplitView';
import {
  SubagentBranchIcon,
  SubagentPolicyToggle,
  SubagentStatusBadge,
  type SubagentRoleKind,
} from './SubagentPolicyToggle';
import { parseSubagentStream } from './subagentStreamParser';

type AgentStreamPaneTab = 'main' | 'prompt' | 'subagents';

export interface AgentStreamWithSubagentsPaneProps {
  readonly streamKey: string;
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage?: string | null | undefined;
  readonly emptyMainPlaceholder?: string | undefined;
  readonly dispatchedPrompt?: NodeDispatchedPromptView | null | undefined;
  readonly nodeRole?: SubagentRoleKind | null | undefined;
  readonly allowSubagents?: boolean | undefined;
  readonly toggleDisabled?: boolean | undefined;
  readonly onToggleAllowSubagents?: (() => void) | undefined;
}

function SubagentTabCountBadge({
  activeCount,
  totalCount,
}: {
  readonly activeCount: number;
  readonly totalCount: number;
}): ReactElement | null {
  const { t } = useTranslation();
  if (activeCount > 0) {
    return (
      <span
        data-testid="stream-tab-subagents-live-badge"
        className="inline-flex items-center gap-1 rounded-full bg-[var(--link-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--link)] tabular-nums"
      >
        <span className="size-1.5 rounded-full bg-[var(--link)]" aria-hidden="true" />
        <span>{t('swarm.stream.activeCount', { active: activeCount })}</span>
      </span>
    );
  }
  if (totalCount > 0) {
    return (
      <span
        data-testid="stream-tab-subagents-count-badge"
        className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums"
      >
        {String(totalCount)}
      </span>
    );
  }
  return null;
}

function PromptTabBadge({
  prompt,
}: {
  readonly prompt: NodeDispatchedPromptView;
}): ReactElement | null {
  if (prompt.deliveryPhase === 'executing') {
    return (
      <span
        data-testid="stream-tab-prompt-live-dot"
        className="size-1.5 rounded-full bg-[var(--link)] animate-pulse"
        aria-hidden="true"
      />
    );
  }
  if (prompt.wakeupMessages.length > 0) {
    return (
      <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">
        {String(prompt.wakeupMessages.length)}
      </span>
    );
  }
  return null;
}

function PolicyControlSlot({
  nodeRole,
  allowSubagents,
  toggleDisabled,
  onToggleAllowSubagents,
}: {
  readonly nodeRole: SubagentRoleKind | null | undefined;
  readonly allowSubagents: boolean | undefined;
  readonly toggleDisabled: boolean | undefined;
  readonly onToggleAllowSubagents: (() => void) | undefined;
}): ReactElement | null {
  if (allowSubagents === undefined) {
    return null;
  }
  const role: SubagentRoleKind = nodeRole ?? 'WORKER';
  if (onToggleAllowSubagents !== undefined) {
    return (
      <SubagentPolicyToggle
        role={role}
        enabled={allowSubagents}
        disabled={toggleDisabled}
        size="xs"
        testId="stream-pane-subagents-toggle"
        onToggle={onToggleAllowSubagents}
      />
    );
  }
  return (
    <SubagentStatusBadge
      role={role}
      enabled={allowSubagents}
      testId="stream-pane-subagents-badge"
    />
  );
}

function tabButtonClass(isActive: boolean): string {
  return `inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 ${
    isActive
      ? 'bg-[var(--background)] font-semibold text-[var(--foreground)] shadow-2xs'
      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
  }`;
}

function MainStreamBody({
  streamKey,
  mainStreamText,
  offset,
  isCompleted,
  isStreaming,
  statusLabel,
  errorMessage,
  emptyMainPlaceholder,
}: {
  readonly streamKey: string;
  readonly mainStreamText: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage: string | null | undefined;
  readonly emptyMainPlaceholder: string | undefined;
}): ReactElement {
  if (emptyMainPlaceholder !== undefined) {
    return (
      <div
        data-testid="stream-empty-main-placeholder"
        className="min-h-[20rem] flex items-center justify-center rounded-2xl bg-[var(--sidebar)]/40 px-5 py-8 text-xs text-[var(--muted-foreground)] font-mono text-center"
      >
        {emptyMainPlaceholder}
      </div>
    );
  }
  return (
    <StreamCatchupRenderer
      streamKey={streamKey}
      text={mainStreamText}
      offset={offset}
      isCompleted={isCompleted}
      isStreaming={isStreaming}
      statusLabel={statusLabel}
      errorMessage={errorMessage}
    />
  );
}

function AgentStreamWithSubagentsPaneInner({
  streamKey,
  text,
  offset,
  isCompleted,
  isStreaming,
  statusLabel,
  errorMessage,
  emptyMainPlaceholder,
  dispatchedPrompt,
  nodeRole,
  allowSubagents,
  toggleDisabled,
  onToggleAllowSubagents,
}: AgentStreamWithSubagentsPaneProps): ReactElement {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<AgentStreamPaneTab>('main');
  const [selectedSubagentId, setSelectedSubagentId] = useState<string | null>(null);
  const parsed = useMemo(() => parseSubagentStream(text), [text]);
  const effectiveTab: AgentStreamPaneTab =
    activeTab === 'prompt' && (dispatchedPrompt === null || dispatchedPrompt === undefined)
      ? 'main'
      : activeTab;

  return (
    <div data-testid="agent-stream-with-subagents-pane" className="space-y-3">
      <div
        data-testid="stream-pane-tab-bar"
        className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/60 bg-[var(--background)]/95 py-2 backdrop-blur-xs"
      >
        <div
          role="tablist"
          aria-label={t('swarm.stream.tabsAria')}
          className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
        >
          <button
            type="button"
            role="tab"
            data-testid="stream-tab-main"
            aria-selected={effectiveTab === 'main'}
            onClick={() => {
              setActiveTab('main');
            }}
            className={tabButtonClass(effectiveTab === 'main')}
          >
            <span>{t('swarm.stream.tabMain')}</span>
          </button>

          {dispatchedPrompt !== null && dispatchedPrompt !== undefined ? (
            <button
              type="button"
              role="tab"
              data-testid="stream-tab-prompt"
              aria-selected={effectiveTab === 'prompt'}
              onClick={() => {
                setActiveTab('prompt');
              }}
              className={tabButtonClass(effectiveTab === 'prompt')}
            >
              <TerminalIcon className="size-3.5 shrink-0" />
              <span>{t('swarm.stream.tabPrompt')}</span>
              <PromptTabBadge prompt={dispatchedPrompt} />
            </button>
          ) : null}

          <button
            type="button"
            role="tab"
            data-testid="stream-tab-subagents"
            aria-selected={effectiveTab === 'subagents'}
            onClick={() => {
              setActiveTab('subagents');
            }}
            className={tabButtonClass(effectiveTab === 'subagents')}
          >
            <SubagentBranchIcon className="size-3.5 shrink-0" />
            <span>{t('swarm.stream.tabSubagents')}</span>
            <SubagentTabCountBadge
              activeCount={parsed.activeSubagentCount}
              totalCount={parsed.subagents.length}
            />
          </button>
        </div>

        <PolicyControlSlot
          nodeRole={nodeRole}
          allowSubagents={allowSubagents}
          toggleDisabled={toggleDisabled}
          onToggleAllowSubagents={onToggleAllowSubagents}
        />
      </div>

      {effectiveTab === 'main' ? (
        <MainStreamBody
          streamKey={streamKey}
          mainStreamText={parsed.mainStreamText}
          offset={offset}
          isCompleted={isCompleted}
          isStreaming={isStreaming}
          statusLabel={statusLabel}
          errorMessage={errorMessage}
          emptyMainPlaceholder={emptyMainPlaceholder}
        />
      ) : effectiveTab === 'prompt' && dispatchedPrompt !== null && dispatchedPrompt !== undefined ? (
        <NodeDispatchedPromptPane prompt={dispatchedPrompt} />
      ) : (
        <SubagentActivitySplitView
          streamKey={streamKey}
          subagents={parsed.subagents}
          activeSubagentCount={parsed.activeSubagentCount}
          selectedSubagentId={selectedSubagentId}
          isCompleted={isCompleted}
          isStreaming={isStreaming}
          allowSubagents={allowSubagents}
          nodeRole={nodeRole}
          onSelectSubagent={setSelectedSubagentId}
        />
      )}
    </div>
  );
}

/**
 * 3-tab live agent stream viewer (`메인 작업` | `전달 프롬프트` | `서브에이전트`) keyed by `streamKey`
 * so switching DAG nodes or Swarm members resets tab/selection state cleanly.
 */
export function AgentStreamWithSubagentsPane(
  props: AgentStreamWithSubagentsPaneProps,
): ReactElement {
  return <AgentStreamWithSubagentsPaneInner key={props.streamKey} {...props} />;
}
