import type { ReactElement } from 'react';
import { CheckIcon, ProfilesIcon } from '../icons/MonolineIcons';
import { StreamCatchupRenderer } from './StreamCatchupRenderer';
import { formatSubagentBoundaryNote } from './dagNodeSubagentSlots';
import {
  SubagentBranchIcon,
  type SubagentRoleKind,
} from './SubagentPolicyToggle';
import type {
  ParsedSubagentStream,
  SubagentActivityStatus,
} from './subagentStreamParser';

interface SubagentStatusPresentation {
  readonly label: string;
  readonly dotClass: string;
  readonly pillClass: string;
}

function statusPresentation(status: SubagentActivityStatus): SubagentStatusPresentation {
  if (status === 'completed') {
    return {
      label: '완료',
      dotClass: 'bg-[var(--success)]',
      pillClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    };
  }
  if (status === 'failed') {
    return {
      label: '실패',
      dotClass: 'bg-[var(--error)]',
      pillClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    };
  }
  return {
    label: '활동 중',
    dotClass: 'bg-[var(--link)]',
    pillClass: 'bg-[var(--link-soft)] text-[var(--link)]',
  };
}

function resolveBannerHeadline(
  totalCount: number,
  activeCount: number,
): string {
  if (activeCount > 0) {
    return `${String(activeCount)}개의 서브에이전트 활동 중`;
  }
  if (totalCount > 0) {
    return `서브에이전트 ${String(totalCount)}개 기록`;
  }
  return '활성 서브에이전트 없음';
}

function SubagentListCard({
  subagent,
  selected,
  parentActive,
  onSelect,
}: {
  readonly subagent: ParsedSubagentStream;
  readonly selected: boolean;
  readonly parentActive: boolean;
  readonly onSelect: (subagentId: string) => void;
}): ReactElement {
  const statusUi = statusPresentation(subagent.status);
  const showPulse = subagent.status === 'running' && parentActive;

  return (
    <button
      type="button"
      data-testid={`subagent-card-${subagent.id}`}
      data-subagent-status={subagent.status}
      aria-pressed={selected}
      onClick={() => {
        onSelect(subagent.id);
      }}
      className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors duration-150 ${
        selected
          ? 'border-[var(--foreground)] bg-[var(--card)] shadow-2xs'
          : 'border-[var(--card-border)] bg-[var(--sidebar)]/70 hover:border-[var(--border)] hover:bg-[var(--card)]'
      }`}
    >
      <span
        className={`relative flex size-8 shrink-0 items-center justify-center rounded-lg border ${
          selected
            ? 'border-[var(--foreground)]/20 bg-[var(--secondary)] text-[var(--foreground)]'
            : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)]'
        }`}
      >
        <ProfilesIcon className="size-4" />
        <span className="absolute -right-0.5 -bottom-0.5 inline-flex size-2.5 items-center justify-center rounded-full bg-[var(--card)]">
          {showPulse ? (
            <span
              aria-hidden="true"
              className="dag-running-dot-ring absolute inset-0 rounded-full bg-[var(--link)]"
            />
          ) : null}
          <span className={`relative size-1.5 rounded-full ${statusUi.dotClass}`} />
        </span>
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="line-clamp-2 text-xs font-medium leading-snug text-[var(--foreground)]">
          {subagent.role}
        </span>
        <span className="flex flex-wrap items-center gap-1 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          <span className="truncate">{subagent.subagentType}</span>
          <span>·</span>
          <span className="truncate">{subagent.model}</span>
        </span>
        <span className="flex items-center justify-between gap-1 font-mono text-[11px] tabular-nums">
          <span className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 ${statusUi.pillClass}`}>
            {subagent.status === 'completed' ? <CheckIcon className="size-2.5 shrink-0" /> : null}
            <span>{statusUi.label}</span>
          </span>
          <span className="text-[var(--muted-foreground)]">{String(subagent.stepCount)}단계</span>
        </span>
      </span>
    </button>
  );
}

function SubagentEmptyState({
  allowSubagents,
  nodeRole,
}: {
  readonly allowSubagents: boolean | undefined;
  readonly nodeRole: SubagentRoleKind | null | undefined;
}): ReactElement {
  const isDisabled = allowSubagents === false;
  return (
    <div
      data-testid="subagent-empty-state"
      className="flex min-h-[16rem] flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)]/50 px-6 py-8 text-center"
    >
      <span className="flex size-9 items-center justify-center rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)]">
        <SubagentBranchIcon className="size-4" />
      </span>
      <p className="text-xs font-semibold text-[var(--foreground)]">
        {isDisabled ? '서브에이전트 실행이 꺼져 있습니다' : '생성된 서브에이전트가 아직 없습니다'}
      </p>
      <p className="max-w-md text-xs leading-relaxed text-[var(--muted-foreground)]">
        {isDisabled
          ? '이 노드의 서브에이전트 토글을 켠 뒤 단계를 재실행하면 서브에이전트 작업 화면이 여기에 표시됩니다.'
          : '담당 에이전트가 서브에이전트를 호출하면 좌측 목록과 우측 실시간 작업화면이 즉시 업데이트됩니다.'}
      </p>
      <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
        {formatSubagentBoundaryNote(nodeRole)}
      </span>
    </div>
  );
}

export interface SubagentActivitySplitViewProps {
  readonly streamKey: string;
  readonly subagents: readonly ParsedSubagentStream[];
  readonly activeSubagentCount: number;
  readonly selectedSubagentId: string | null;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly allowSubagents?: boolean | undefined;
  readonly nodeRole?: SubagentRoleKind | null | undefined;
  readonly onSelectSubagent: (subagentId: string) => void;
}

export function SubagentActivitySplitView({
  streamKey,
  subagents,
  activeSubagentCount,
  selectedSubagentId,
  isCompleted,
  isStreaming,
  allowSubagents,
  nodeRole,
  onSelectSubagent,
}: SubagentActivitySplitViewProps): ReactElement {
  const selected =
    subagents.find((item) => item.id === selectedSubagentId) ??
    subagents.find((item) => item.status === 'running') ??
    subagents[0] ??
    null;

  return (
    <div data-testid="subagent-activity-view" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 px-3 py-2">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`size-2 shrink-0 rounded-full ${
              activeSubagentCount > 0 ? 'bg-[var(--link)]' : 'bg-[var(--muted-foreground)]/50'
            }`}
            aria-hidden="true"
          />
          <span
            data-testid="subagent-activity-banner-count"
            className="font-semibold text-[var(--foreground)] tabular-nums"
          >
            {resolveBannerHeadline(subagents.length, activeSubagentCount)}
          </span>
          {activeSubagentCount > 0 && subagents.length > activeSubagentCount ? (
            <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
              · 총 {String(subagents.length)}개
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
          {formatSubagentBoundaryNote(nodeRole)}
        </span>
      </div>

      {selected === null ? (
        <SubagentEmptyState allowSubagents={allowSubagents} nodeRole={nodeRole} />
      ) : (
        <div className="grid min-h-[20rem] grid-cols-1 gap-3 md:grid-cols-[224px_minmax(0,1fr)]">
          <div
            data-testid="subagent-list"
            role="list"
            aria-label="서브에이전트 목록"
            className="codex-scroll max-h-[28rem] space-y-2 overflow-y-auto pr-1"
          >
            {subagents.map((subagent) => (
              <div key={subagent.id} role="listitem">
                <SubagentListCard
                  subagent={subagent}
                  selected={subagent.id === selected.id}
                  parentActive={!isCompleted && isStreaming}
                  onSelect={onSelectSubagent}
                />
              </div>
            ))}
          </div>

          <div
            data-testid="subagent-work-screen"
            className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] pb-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--foreground)]">
                  작업화면
                </span>
                <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                  {selected.role}
                </span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                <span>{selected.engine}</span>
                <span>·</span>
                <span>{selected.model}</span>
                <span
                  className={`rounded-lg px-1.5 py-0.5 font-medium ${statusPresentation(selected.status).pillClass}`}
                >
                  {statusPresentation(selected.status).label}
                </span>
              </div>
            </div>

            <div className="codex-scroll min-h-[16rem] max-h-[26rem] flex-1 overflow-y-auto pr-1">
              <StreamCatchupRenderer
                streamKey={`${streamKey}::subagent::${selected.id}`}
                text={selected.streamText}
                offset={selected.streamText.length}
                isCompleted={isCompleted || selected.status !== 'running'}
                isStreaming={isStreaming && selected.status === 'running'}
                statusLabel={`SUBAGENT · ${selected.engine.toUpperCase()} · ${selected.status.toUpperCase()}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
