import { useState, type ReactElement } from 'react';
import { CheckIcon, ChevronDownIcon } from '../icons/MonolineIcons';

export interface FlowCompletionBannerProps {
  readonly testId: string;
  readonly mode: 'swarm' | 'dag';
  readonly metricsLabel: string;
  readonly deliverableAuthor?: string | null | undefined;
  readonly deliverableSeq?: number | null | undefined;
  readonly deliverableSummary?: string | null | undefined;
  readonly onOpenConversation: () => void;
  readonly onInspectDeliverable?: (() => void) | undefined;
  readonly inspectButtonLabel?: string | undefined;
}

export function FlowCompletionBanner({
  testId,
  mode,
  metricsLabel,
  deliverableAuthor,
  deliverableSeq,
  deliverableSummary,
  onOpenConversation,
  onInspectDeliverable,
  inspectButtonLabel,
}: FlowCompletionBannerProps): ReactElement {
  const [expanded, setExpanded] = useState<boolean>(true);
  const trimmedSummary = deliverableSummary?.trim() ?? '';
  const hasSummary = trimmedSummary.length > 0;
  const badgeText = mode === 'dag' ? 'DAG FLOW COMPLETED' : 'SWARM FLOW COMPLETED';
  const titleText =
    mode === 'dag' ? '전체 DAG 파이프라인 실행 완료' : '전체 Swarm 협업 플로우 완료';

  return (
    <div
      data-testid={testId}
      role="status"
      className="rounded-2xl border border-[color-mix(in_srgb,var(--success)_38%,var(--border))] bg-[var(--success-soft)]/45 px-4 py-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--success)] text-[var(--background)]">
            <CheckIcon className="size-3" />
          </span>
          <span className="rounded-full bg-[var(--success)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--background)]">
            {badgeText}
          </span>
          <span className="text-xs font-semibold text-[var(--foreground)]">{titleText}</span>
          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            · {metricsLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onInspectDeliverable !== undefined && inspectButtonLabel !== undefined ? (
            <button
              type="button"
              onClick={onInspectDeliverable}
              className="cursor-pointer rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
            >
              {inspectButtonLabel}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onOpenConversation}
            className="cursor-pointer rounded-full bg-[var(--foreground)] px-3 py-1 text-[11px] font-semibold text-[var(--background)] transition-opacity hover:opacity-90"
          >
            대화 스레드에서 결과 보기
          </button>

          {hasSummary ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={expanded ? '최종 완료 요약 접기' : '최종 완료 요약 펼치기'}
              onClick={() => {
                setExpanded((prev) => !prev);
              }}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
            >
              <ChevronDownIcon
                className={`size-3.5 transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
              />
            </button>
          ) : null}
        </div>
      </div>

      {hasSummary && expanded ? (
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--card)]/95 px-3.5 py-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--muted-foreground)]">
            <span className="font-semibold text-[var(--success)]">
              최종 산출 요약
              {deliverableAuthor != null && deliverableAuthor.length > 0
                ? ` · @${deliverableAuthor}`
                : ''}
              {deliverableSeq != null ? ` (#${String(deliverableSeq)})` : ''}
            </span>
          </div>
          <p className="codex-scroll max-h-40 overflow-y-auto text-xs leading-relaxed text-[var(--foreground)] whitespace-pre-wrap select-text">
            {trimmedSummary}
          </p>
        </div>
      ) : null}
    </div>
  );
}
