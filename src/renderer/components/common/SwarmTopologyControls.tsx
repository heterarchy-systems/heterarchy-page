import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  PauseIcon,
  PlayIcon,
  StepStartIcon,
} from '../icons/MonolineIcons';
import type { SwarmBoardMessageView, SwarmMemberView } from '../types/uiModels';
import { formatSwarmMessageTime } from './swarmTopologyLayout';

const MAX_INSPECTOR_PREVIEW_CHARS = 240;

function StudioTogglePill({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
}): ReactElement {
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--link)] ${
        checked
          ? 'border-[var(--foreground)] bg-[var(--secondary)] text-[var(--foreground)]'
          : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:border-[var(--muted-foreground)] hover:text-[var(--foreground)]'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={`inline-flex size-3.5 items-center justify-center rounded-full border transition-colors duration-150 ${
          checked
            ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
            : 'border-[var(--border)] bg-[var(--background)]'
        }`}
      >
        {checked ? <CheckIcon className="size-2.5" /> : null}
      </span>
      <span>{label}</span>
    </label>
  );
}

export interface SwarmTopologyToolbarProps {
  readonly mode: 'studio' | 'compact';
  readonly postCount: number;
  readonly clampedReplayStep: number;
  readonly isActivelyPlaying: boolean;
  readonly activePost: SwarmBoardMessageView | undefined;
  readonly hideInactive: boolean;
  readonly expandAll: boolean;
  readonly zoomPercent: number;
  readonly isTallCanvas?: boolean | undefined;
  readonly isRunCompleted?: boolean | undefined;
  readonly onStepStart: () => void;
  readonly onStepPrev: () => void;
  readonly onStepNext: () => void;
  readonly onTogglePlay: () => void;
  readonly onScrub: (step: number) => void;
  readonly onJumpLive: () => void;
  readonly onToggleHideInactive: (next: boolean) => void;
  readonly onToggleExpandAll: (next: boolean) => void;
  readonly onZoomOut: () => void;
  readonly onZoomReset: () => void;
  readonly onZoomIn: () => void;
  readonly onToggleTallCanvas?: (() => void) | undefined;
}

export function SwarmTopologyToolbar({
  mode,
  postCount,
  clampedReplayStep,
  isActivelyPlaying,
  activePost,
  hideInactive,
  expandAll,
  zoomPercent,
  isTallCanvas = false,
  isRunCompleted = false,
  onStepStart,
  onStepPrev,
  onStepNext,
  onTogglePlay,
  onScrub,
  onJumpLive,
  onToggleHideInactive,
  onToggleExpandAll,
  onZoomOut,
  onZoomReset,
  onZoomIn,
  onToggleTallCanvas,
}: SwarmTopologyToolbarProps): ReactElement {
  const { t } = useTranslation();
  const isAtLive = postCount > 0 && clampedReplayStep >= postCount;
  const pct =
    postCount <= 1 ? 100 : Math.round(((clampedReplayStep - 1) / (postCount - 1)) * 100);
  const scrubberBackground = `linear-gradient(to right, var(--link) 0%, var(--link) ${String(pct)}%, color-mix(in srgb, var(--border) 82%, transparent) ${String(pct)}%, color-mix(in srgb, var(--border) 82%, transparent) 100%)`;

  return (
    <div className="space-y-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-3.5 py-3 shadow-2xs">
      <div className="flex items-center gap-2">
        <div className="inline-flex items-center gap-1 rounded-full bg-[var(--sidebar)] p-0.5 border border-[var(--card-border)]">
          <button
            type="button"
            onClick={onStepStart}
            aria-label={t('swarm.topology.stepStartAria')}
            title={t('swarm.topology.stepStartTitle')}
            className="cursor-pointer rounded-full p-1.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <StepStartIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onStepPrev}
            disabled={clampedReplayStep <= 1}
            aria-label={t('swarm.topology.prevAria')}
            title={t('swarm.topology.prevTitle')}
            className="cursor-pointer rounded-full p-1.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowLeftIcon className="size-3" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary-hover)]"
          >
            {isActivelyPlaying ? (
              <PauseIcon className="size-3" />
            ) : (
              <PlayIcon className="size-3" />
            )}
            <span>{t(isActivelyPlaying ? 'swarm.topology.pause' : 'swarm.topology.play')}</span>
          </button>
          <button
            type="button"
            onClick={onStepNext}
            disabled={clampedReplayStep >= postCount}
            aria-label={t('swarm.topology.nextAria')}
            title={t('swarm.topology.nextTitle')}
            className="cursor-pointer rounded-full p-1.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowRightIcon className="size-3" />
          </button>
        </div>

        <input
          type="range"
          min={1}
          max={Math.max(1, postCount)}
          value={clampedReplayStep}
          aria-label={t('swarm.topology.scrubberAria')}
          style={{ background: scrubberBackground }}
          onChange={(event) => {
            onScrub(Number(event.target.value));
          }}
          className="swarm-studio-scrubber min-w-0 flex-1"
        />

        <button
          type="button"
          onClick={onJumpLive}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 ${
            isAtLive
              ? 'border-[color-mix(in_srgb,var(--success)_38%,var(--border))] bg-[var(--success-soft)] text-[var(--success)]'
              : 'border-[var(--border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          <span
            className={`size-1.5 rounded-full ${isAtLive ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'}`}
            aria-hidden="true"
          />
          <span>{t(isRunCompleted ? 'swarm.state.completed' : 'swarm.topology.live')}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[var(--muted-foreground)] tabular-nums">
          <span className="font-semibold text-[var(--foreground)]">
            {clampedReplayStep} / {postCount}
            {activePost !== undefined
              ? ` · #${String(activePost.sequence)} (${formatSwarmMessageTime(activePost.submittedAtMs)})`
              : ''}
          </span>
          {mode === 'studio' ? (
            <div className="hidden sm:flex items-center gap-3 font-sans text-[11px] text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`size-2 rounded-full ${isRunCompleted ? 'bg-[var(--success)]' : 'bg-[var(--link)]'}`}
                  aria-hidden="true"
                />
                <span>{t(isRunCompleted ? 'swarm.state.completed' : 'swarm.state.working')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 border-t-2 border-[var(--link)]" aria-hidden="true" />
                <span>{t('swarm.topology.currentMessage')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3.5 border-t border-dashed border-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <span>@all</span>
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StudioTogglePill
            label={t('swarm.topology.hideInactive')}
            checked={hideInactive}
            onChange={onToggleHideInactive}
          />
          <StudioTogglePill
            label={t('swarm.topology.expandAll')}
            checked={expandAll}
            onChange={onToggleExpandAll}
          />
          {mode === 'studio' && onToggleTallCanvas !== undefined ? (
            <button
              type="button"
              data-testid="swarm-graph-height-toggle"
              onClick={onToggleTallCanvas}
              className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:border-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              {t(isTallCanvas ? 'swarm.topology.defaultHeight' : 'swarm.topology.tallHeight')}
            </button>
          ) : null}

          <div
            data-testid="swarm-graph-zoom-controls"
            className="inline-flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5 font-mono text-[11px]"
          >
            <button
              type="button"
              aria-label={t('swarm.topology.zoomOutAria')}
              disabled={zoomPercent <= 55}
              onClick={onZoomOut}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35"
            >
              -
            </button>
            <button
              type="button"
              aria-label={t('swarm.topology.zoomResetAria')}
              onClick={onZoomReset}
              className="cursor-pointer rounded-full px-2 py-0.5 font-semibold text-[var(--foreground)] tabular-nums hover:bg-[var(--secondary)]"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              aria-label={t('swarm.topology.zoomInAria')}
              disabled={zoomPercent >= 175}
              onClick={onZoomIn}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SwarmTopologyInspectorStrip({
  activePost,
  selectedMember,
  isRunCompleted = false,
  onOpenMemberStream,
}: {
  readonly activePost: SwarmBoardMessageView | undefined;
  readonly selectedMember: SwarmMemberView | null;
  readonly isRunCompleted?: boolean | undefined;
  readonly onOpenMemberStream?: ((member: SwarmMemberView) => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  if (activePost === undefined && selectedMember === null) {
    return null;
  }

  const trimmedBody = activePost?.body.trim() ?? '';
  const isLongBody = trimmedBody.length > MAX_INSPECTOR_PREVIEW_CHARS;
  const displayBody =
    isLongBody && !expanded
      ? `${trimmedBody.slice(0, MAX_INSPECTOR_PREVIEW_CHARS).trimEnd()}…`
      : trimmedBody;
  const recipientSummary =
    activePost === undefined
      ? ''
      : activePost.mentionsAll
        ? '@all'
        : activePost.recipients.length > 0
          ? activePost.recipients.map((r) => `@${r}`).join(' ')
          : '#main';

  return (
    <div
      data-testid="swarm-topology-inspector"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3 space-y-2.5 shadow-2xs"
    >
      {activePost !== undefined ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-xs">
              <span className="rounded-lg bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--link)] tabular-nums">
                #{activePost.sequence}
              </span>
              <span className="font-semibold text-[var(--foreground)]">
                @{activePost.authorRosterName}
              </span>
              <ArrowRightIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
              <span className="truncate text-[var(--muted-foreground)]">{recipientSummary}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {formatSwarmMessageTime(activePost.submittedAtMs)}
              </span>
              {isLongBody ? (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded((prev) => !prev);
                  }}
                  className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)]"
                >
                  {t(expanded ? 'swarm.common.collapse' : 'swarm.topology.showAll')}
                </button>
              ) : null}
            </div>
          </div>

          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
            {displayBody}
          </p>
        </div>
      ) : null}

      {selectedMember !== null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] pt-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-xs">
            <span className="font-semibold text-[var(--foreground)]">
              @{selectedMember.rosterName}
            </span>
            <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
              {selectedMember.roleKind}
            </span>
            <span className="truncate text-[11px] text-[var(--muted-foreground)]">
              {selectedMember.modelLabel}
            </span>
            <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('swarm.common.turns', { turns: selectedMember.turnsUsed })}
            </span>
            {isRunCompleted && selectedMember.memberState === 'WAITING' ? (
              <span className="rounded-lg bg-[var(--success-soft)] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-[var(--success)]">
                {t('swarm.state.completed')}
              </span>
            ) : null}
          </div>

          {onOpenMemberStream !== undefined ? (
            <button
              type="button"
              data-testid="swarm-topology-open-stream-btn"
              onClick={() => {
                onOpenMemberStream(selectedMember);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--link)_35%,var(--border))] bg-[var(--link-soft)] px-3 py-1 text-xs font-medium text-[var(--link)] transition-colors duration-150 hover:bg-[var(--secondary)]"
            >
              <span>{t(isRunCompleted ? 'swarm.topology.viewAgentOutput' : 'swarm.topology.viewLiveStream')}</span>
              <ArrowRightIcon className="size-3 shrink-0" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
