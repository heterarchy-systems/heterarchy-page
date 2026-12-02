import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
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
  readonly labelKey: 'swarm.subagents.statusCompleted' | 'swarm.subagents.statusFailed' | 'swarm.subagents.statusRunning';
  readonly dotClass: string;
  readonly pillClass: string;
}

function statusPresentation(status: SubagentActivityStatus): SubagentStatusPresentation {
  if (status === 'completed') {
    return {
      labelKey: 'swarm.subagents.statusCompleted',
      dotClass: 'bg-[var(--success)]',
      pillClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    };
  }
  if (status === 'failed') {
    return {
      labelKey: 'swarm.subagents.statusFailed',
      dotClass: 'bg-[var(--error)]',
      pillClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    };
  }
  return {
    labelKey: 'swarm.subagents.statusRunning',
    dotClass: 'bg-[var(--link)]',
    pillClass: 'bg-[var(--link-soft)] text-[var(--link)]',
  };
}

function resolveBannerHeadline(
  t: TFunction,
  totalCount: number,
  activeCount: number,
): string {
  if (activeCount > 0) {
    return t('swarm.subagents.bannerActive', { active: activeCount });
  }
  if (totalCount > 0) {
    return t('swarm.subagents.bannerRecorded', { total: totalCount });
  }
  return t('swarm.subagents.bannerNone');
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
  const { t } = useTranslation();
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
            <span>{t(statusUi.labelKey)}</span>
          </span>
          <span className="text-[var(--muted-foreground)]">{t('swarm.subagents.steps', { steps: subagent.stepCount })}</span>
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
  const { t } = useTranslation();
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
        {t(isDisabled ? 'swarm.subagents.emptyDisabledTitle' : 'swarm.subagents.emptyTitle')}
      </p>
      <p className="max-w-md text-xs leading-relaxed text-[var(--muted-foreground)]">
        {t(isDisabled ? 'swarm.subagents.emptyDisabledBody' : 'swarm.subagents.emptyBody')}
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
  const { t } = useTranslation();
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
            {resolveBannerHeadline(t, subagents.length, activeSubagentCount)}
          </span>
          {activeSubagentCount > 0 && subagents.length > activeSubagentCount ? (
            <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('swarm.subagents.totalSuffix', { total: subagents.length })}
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
            aria-label={t('swarm.subagents.listAria')}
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
                <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--foreground)]">
                  {t('swarm.subagents.workView')}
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
                  {t(statusPresentation(selected.status).labelKey)}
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
