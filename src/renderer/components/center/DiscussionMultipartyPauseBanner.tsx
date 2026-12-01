import { useState, type ReactElement, type Ref } from 'react';
import type {
  DiscussionBudgetState,
  DiscussionParticipantFailure,
  DiscussionPauseResolutionAction,
  DiscussionSpec,
  ParticipantModelSwapInput,
  ResumeDiscussionSessionRequest,
} from '../../api/types';
import { pickReplacementUsableModel, type ModelAvailability } from '../../config/modelAvailability';
import {
  BENCHMARK_MODELS,
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  AlertIcon,
  ArrowRightIcon,
  GitBranchForkIcon,
  PlayIcon,
  RefreshIcon,
} from '../icons/MonolineIcons';
import { DiscussionModelPicker } from './DiscussionModelPicker';
import {
  formatIncompatibleResumeNotice,
  type IncompatibleResumeErrorInfo,
} from './discussionRoomMultipartyHelpers';
import { clampModelEffect } from './orchestrationPromptBuilders';
import type { DiscussionParticipantRole } from './runDiscussion';

const RECOVERY_ROLE_LABEL: Readonly<Record<DiscussionParticipantRole, string>> = {
  a: '참가자 A',
  moderator: '중재자',
  b: '참가자 B',
};

export function DiscussionResumeRecoveryBar({
  sectionRef,
  initialModels,
  initialEffects,
  quotaExhaustedRole,
  availabilityMap,
  busy,
  onResume,
}: {
  readonly sectionRef?: Ref<HTMLElement> | undefined;
  readonly initialModels: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly initialEffects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly quotaExhaustedRole: DiscussionParticipantRole | null;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly busy: boolean;
  readonly onResume: (
    models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>,
    effects: Readonly<Record<DiscussionParticipantRole, string>>,
  ) => Promise<void>;
}): ReactElement {
  const [draftModels, setDraftModels] =
    useState<Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>>(initialModels);
  const [draftEffects, setDraftEffects] =
    useState<Readonly<Record<DiscussionParticipantRole, string>>>(initialEffects);

  const roles: readonly DiscussionParticipantRole[] = ['a', 'moderator', 'b'];
  const hasBlockedSeat = roles.some(
    (role) => availabilityMap?.get(draftModels[role].id)?.usable === false,
  );

  const handleAutoSwapBlocked = (): void => {
    if (availabilityMap === undefined) {
      return;
    }
    const nextModels = { ...draftModels };
    const nextEffects = { ...draftEffects };
    for (const role of ['a', 'b', 'moderator'] as const) {
      const avail = availabilityMap.get(nextModels[role].id);
      const isTarget = (avail !== undefined && !avail.usable) || quotaExhaustedRole === role;
      if (!isTarget) {
        continue;
      }
      const replacement = pickReplacementUsableModel(BENCHMARK_MODELS, availabilityMap, new Set());
      if (replacement !== null) {
        nextModels[role] = replacement;
        nextEffects[role] = replacement.defaultEffect;
      }
    }
    setDraftModels(nextModels);
    setDraftEffects(nextEffects);
  };

  return (
    <section
      ref={sectionRef}
      aria-label="중단 지점 이어하기 및 좌석 모델 교체"
      data-testid="discussion-resume-recovery-bar"
      className="w-full space-y-3 rounded-2xl border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)]/70 p-4 text-left"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <AlertIcon className="size-4 shrink-0 text-[var(--debate-butter-accent)]" />
            <h3 className="text-sm font-bold tracking-tight text-[var(--debate-butter-ink)]">
              중단 지점 이어하기 · 좌석 모델 교체
            </h3>
          </div>
          <p className="text-xs text-[var(--debate-butter-muted)]">
            {quotaExhaustedRole !== null
              ? `${RECOVERY_ROLE_LABEL[quotaExhaustedRole]} 모델의 사용 한도가 소진되어 일시 정지되었습니다. 좌석 모델을 교체한 뒤 이어하기를 눌러주세요.`
              : hasBlockedSeat
                ? '현재 좌석에 사용 불가 모델이 포함되어 있습니다. 좌석 모델을 교체한 뒤 이어하기를 눌러주세요.'
                : '완료된 발언을 유지한 채 좌석 모델을 교체하거나 현재 설정으로 중단 지점부터 이어갈 수 있습니다.'}
          </p>
        </div>

        {availabilityMap !== undefined && (hasBlockedSeat || quotaExhaustedRole !== null) ? (
          <button
            type="button"
            data-testid="discussion-resume-auto-swap-button"
            disabled={busy}
            onClick={handleAutoSwapBlocked}
            className={`${TW_BTN_SECONDARY} shrink-0`}
          >
            <RefreshIcon className="size-3.5" />
            <span>가용 모델 자동 교체</span>
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {roles.map((role) => {
          const isExhausted = quotaExhaustedRole === role;
          const seatModel = draftModels[role];
          const seatEffect = clampModelEffect(seatModel, draftEffects[role]);
          return (
            <div
              key={role}
              data-testid={`discussion-resume-seat-${role}`}
              className={`space-y-1.5 rounded-xl border bg-[var(--card)] p-2.5 ${
                isExhausted ? 'border-[var(--error)]/55' : 'border-[var(--card-border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-[var(--foreground)]">
                  {RECOVERY_ROLE_LABEL[role]}
                </span>
                {isExhausted ? (
                  <span className="rounded-full bg-[var(--error-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--error)]">
                    한도 소진
                  </span>
                ) : null}
              </div>

              <DiscussionModelPicker
                label={`${RECOVERY_ROLE_LABEL[role]} 재개`}
                model={seatModel}
                disabled={busy}
                availabilityMap={availabilityMap}
                onChange={(nextModel) => {
                  setDraftModels((prev) => ({ ...prev, [role]: nextModel }));
                  setDraftEffects((prev) => ({ ...prev, [role]: nextModel.defaultEffect }));
                }}
              />

              <select
                aria-label={`${RECOVERY_ROLE_LABEL[role]} 재개 Effect`}
                disabled={busy}
                value={seatEffect}
                onChange={(event) => {
                  const eff = event.currentTarget.value;
                  setDraftEffects((prev) => ({
                    ...prev,
                    [role]: clampModelEffect(seatModel, eff),
                  }));
                }}
                className="w-full rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-1 font-mono text-[11px] text-[var(--foreground)] focus:outline-none"
              >
                {seatModel.effects.map((eff) => (
                  <option key={eff} value={eff}>
                    {formatNativeEffectTitle(eff)}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        <button
          type="button"
          data-testid="discussion-resume-submit-button"
          disabled={busy || hasBlockedSeat}
          onClick={() => {
            void onResume(draftModels, draftEffects);
          }}
          className={`${TW_BTN_PRIMARY} px-4 py-1.5`}
        >
          <span>{busy ? '이어서 실행 중...' : '모델 적용 후 이어하기'}</span>
          <ArrowRightIcon className="size-3.5" />
        </button>
      </div>
    </section>
  );
}

export interface DiscussionMultipartyPauseBannerProps {
  readonly pauseReason?: string | null | undefined;
  readonly participantFailures: readonly DiscussionParticipantFailure[];
  readonly budget?: DiscussionBudgetState | null | undefined;
  readonly spec?: DiscussionSpec | null | undefined;
  readonly busy: boolean;
  readonly onResumeMultiparty?: ((request: ResumeDiscussionSessionRequest) => Promise<void>) | undefined;
  readonly incompatibleResumeError?: IncompatibleResumeErrorInfo | null | undefined;
  readonly forkBusy?: boolean | undefined;
  readonly onForkWithCurrentPromptBundle?: (() => Promise<void>) | undefined;
}

function IncompatibleResumeForkCard({
  errorInfo,
  busy,
  onForkWithCurrentPromptBundle,
}: {
  readonly errorInfo: IncompatibleResumeErrorInfo;
  readonly busy: boolean;
  readonly onForkWithCurrentPromptBundle?: (() => Promise<void>) | undefined;
}): ReactElement {
  const notice = formatIncompatibleResumeNotice(errorInfo.code);
  const showDetail =
    errorInfo.message.trim().length > 0 &&
    errorInfo.message.trim() !== errorInfo.code &&
    errorInfo.message.trim() !== notice;

  return (
    <div
      data-testid="discussion-incompatible-resume-banner"
      className="w-full space-y-2.5 rounded-2xl border border-[var(--error)]/40 bg-[var(--error-soft)]/50 px-4 py-3 text-xs text-[var(--foreground)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertIcon className="mt-0.5 size-4 shrink-0 text-[var(--error)]" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                저장된 프롬프트 스냅샷을 그대로 재개할 수 없습니다
              </h3>
              <span className="rounded-lg bg-[var(--error-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--error)]">
                {errorInfo.code}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--foreground)]">{notice}</p>
            {showDetail ? (
              <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                {errorInfo.message}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {onForkWithCurrentPromptBundle !== undefined ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            data-testid="discussion-fork-current-bundle-btn"
            onClick={() => {
              void onForkWithCurrentPromptBundle();
            }}
            className={`${TW_BTN_PRIMARY} px-3.5 py-1.5`}
          >
            <GitBranchForkIcon className="size-3.5" />
            <span>
              {busy
                ? '현재 프롬프트 번들로 분기 생성 중...'
                : '현재 프롬프트 번들로 새 분기 이어가기'}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function buildParticipantModelSwaps(
  participantFailures: readonly DiscussionParticipantFailure[],
  swapDrafts: Readonly<Record<string, string>>,
): readonly ParticipantModelSwapInput[] {
  const swaps: ParticipantModelSwapInput[] = [];
  for (const failure of participantFailures) {
    const selectedModelId = swapDrafts[failure.participantId];
    if (selectedModelId === undefined || selectedModelId.length === 0) {
      continue;
    }
    const catalogModel: BenchmarkModelSpec | undefined = BENCHMARK_MODELS.find(
      (m) => m.id === selectedModelId,
    );
    if (catalogModel !== undefined) {
      swaps.push({
        participantId: failure.participantId,
        provider: catalogModel.provider,
        modelId: catalogModel.id,
        effect: catalogModel.defaultEffect,
        reason: `Paused seat recovery (${failure.reasonCode})`,
      });
    }
  }
  return swaps;
}

function ParticipantFailuresList({
  participantFailures,
  participantNameById,
  swapDrafts,
  onChangeSwapDraft,
}: {
  readonly participantFailures: readonly DiscussionParticipantFailure[];
  readonly participantNameById: ReadonlyMap<string, string>;
  readonly swapDrafts: Readonly<Record<string, string>>;
  readonly onChangeSwapDraft: (participantId: string, modelId: string) => void;
}): ReactElement | null {
  if (participantFailures.length === 0) {
    return null;
  }
  return (
    <div className="space-y-2" data-testid="discussion-participant-failures-list">
      {participantFailures.map((failure) => {
        const seatLabel = participantNameById.get(failure.participantId) ?? failure.participantId;
        return (
          <div
            key={`${failure.participantId}-${failure.stepId}`}
            data-testid={`discussion-failure-row-${failure.participantId}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">
                  {seatLabel} ({failure.participantId})
                </span>
                <span className="rounded-lg bg-[var(--error-soft)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--error)]">
                  {failure.reasonCode}
                </span>
                {failure.quotaExhausted ? (
                  <span className="rounded-lg bg-[var(--warning-soft)] px-1.5 py-0.5 text-[11px] text-[var(--warning)]">
                    할당량 소진
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-[var(--muted-foreground)]">{failure.message}</p>
            </div>

            <select
              aria-label={`${failure.participantId} 교체 모델 선택`}
              data-testid={`discussion-failure-swap-select-${failure.participantId}`}
              value={swapDrafts[failure.participantId] ?? ''}
              onChange={(event) => {
                onChangeSwapDraft(failure.participantId, event.target.value);
              }}
              className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs text-[var(--foreground)]"
            >
              <option value="">교체 모델 선택...</option>
              {BENCHMARK_MODELS.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.displayName}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}

function BudgetWaitingControls({
  budget,
  extraBudget,
  busy,
  onChangeExtraBudget,
  onApproveExtraBudget,
}: {
  readonly budget: DiscussionBudgetState;
  readonly extraBudget: number;
  readonly busy: boolean;
  readonly onChangeExtraBudget: (value: number) => void;
  readonly onApproveExtraBudget: () => void;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2">
      <span className="text-xs font-medium text-[var(--foreground)]">
        추가 호출 예산 (필요 범위: {String(budget.requiredExtraCallsMin ?? 1)}~
        {String(budget.requiredExtraCallsMax ?? 12)}회)
      </span>
      <input
        type="number"
        aria-label="추가 호출 예산"
        data-testid="discussion-extra-budget-input"
        min={1}
        max={128}
        value={extraBudget}
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10);
          if (Number.isFinite(parsed) && parsed >= 1) {
            onChangeExtraBudget(Math.min(128, parsed));
          }
        }}
        className="w-20 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-center font-mono text-xs tabular-nums"
      />
      <button
        type="button"
        disabled={busy}
        data-testid="discussion-approve-extra-budget-btn"
        onClick={onApproveExtraBudget}
        className={`${TW_BTN_PRIMARY} px-3 py-1`}
      >
        <PlayIcon className="size-3.5" />
        <span>예산 추가 후 재개</span>
      </button>
    </div>
  );
}

function buildPauseResolutionRequest(
  action: DiscussionPauseResolutionAction,
  preparedSwaps: readonly ParticipantModelSwapInput[],
  isBudgetWaiting: boolean,
  extraBudget: number,
): ResumeDiscussionSessionRequest {
  const swaps = action === 'swap_model_and_resume' ? preparedSwaps : [];
  return {
    pauseResolution: action,
    ...(swaps.length > 0 ? { participantModelSwaps: swaps } : {}),
    ...(isBudgetWaiting ? { extraCallBudget: extraBudget } : {}),
  };
}

function PauseResolutionActionsRow({
  busy,
  hasParticipantFailures,
  hasPreparedSwaps,
  onTriggerAction,
}: {
  readonly busy: boolean;
  readonly hasParticipantFailures: boolean;
  readonly hasPreparedSwaps: boolean;
  readonly onTriggerAction: (action: DiscussionPauseResolutionAction) => void;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <button
        type="button"
        disabled={busy}
        data-testid="discussion-pause-action-retry"
        onClick={() => {
          onTriggerAction('retry');
        }}
        className={TW_BTN_SECONDARY}
      >
        <RefreshIcon className="size-3.5" />
        <span>재시도</span>
      </button>

      {hasParticipantFailures ? (
        <button
          type="button"
          disabled={busy || !hasPreparedSwaps}
          data-testid="discussion-pause-action-swap"
          onClick={() => {
            onTriggerAction('swap_model_and_resume');
          }}
          className={`${TW_BTN_PRIMARY} px-3 py-1.5`}
        >
          <PlayIcon className="size-3.5" />
          <span>모델 교체 후 재개</span>
        </button>
      ) : null}

      <button
        type="button"
        disabled={busy}
        data-testid="discussion-pause-action-defer"
        onClick={() => {
          onTriggerAction('defer_obligation_and_continue');
        }}
        className={TW_BTN_SECONDARY}
      >
        <span>검토 의무 보류 후 진행</span>
      </button>

      <button
        type="button"
        disabled={busy}
        data-testid="discussion-pause-action-finish-partial"
        onClick={() => {
          onTriggerAction('finish_partial');
        }}
        className={TW_BTN_SECONDARY}
      >
        <span>부분 결과 종료</span>
      </button>
    </div>
  );
}

export function DiscussionMultipartyPauseBanner({
  pauseReason,
  participantFailures,
  budget,
  spec,
  busy,
  onResumeMultiparty,
  incompatibleResumeError = null,
  forkBusy = false,
  onForkWithCurrentPromptBundle,
}: DiscussionMultipartyPauseBannerProps): ReactElement | null {
  const [swapDrafts, setSwapDrafts] = useState<Readonly<Record<string, string>>>({});
  const [extraBudget, setExtraBudget] = useState<number>(() =>
    Math.max(1, budget?.requiredExtraCallsMin ?? 4),
  );

  const isBudgetWaiting = budget?.budgetExhaustedWaiting === true;
  const hasStandardPause =
    onResumeMultiparty !== undefined &&
    (participantFailures.length > 0 || isBudgetWaiting || pauseReason != null);

  if (!hasStandardPause) {
    if (incompatibleResumeError === null) {
      return null;
    }
    return (
      <IncompatibleResumeForkCard
        errorInfo={incompatibleResumeError}
        busy={busy || forkBusy}
        onForkWithCurrentPromptBundle={onForkWithCurrentPromptBundle}
      />
    );
  }

  const participantNameById = new Map(
    (spec?.participants ?? []).map((item) => [item.participantId, item.displayName]),
  );
  const preparedSwaps = buildParticipantModelSwaps(participantFailures, swapDrafts);
  const triggerAction = (action: DiscussionPauseResolutionAction): void => {
    void onResumeMultiparty(
      buildPauseResolutionRequest(action, preparedSwaps, isBudgetWaiting, extraBudget),
    );
  };

  return (
    <section
      role="region"
      aria-label="일시정지 복구 및 응답 필요"
      data-testid="discussion-multiparty-pause-banner"
      className="w-full space-y-3 rounded-2xl border border-[var(--warning)]/40 bg-[var(--warning-soft)]/50 px-5 py-4 text-xs text-[var(--foreground)]"
    >
      {incompatibleResumeError !== null ? (
        <IncompatibleResumeForkCard
          errorInfo={incompatibleResumeError}
          busy={busy || forkBusy}
          onForkWithCurrentPromptBundle={onForkWithCurrentPromptBundle}
        />
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertIcon className="mt-0.5 size-4 shrink-0 text-[var(--warning)]" />
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {isBudgetWaiting ? '예산 대기 — 추가 호출 승인 필요' : '일시정지 — 응답 필요'}
            </h3>
            {pauseReason != null ? (
              <p className="text-xs text-[var(--muted-foreground)]">{pauseReason}</p>
            ) : null}
          </div>
        </div>
      </div>

      <ParticipantFailuresList
        participantFailures={participantFailures}
        participantNameById={participantNameById}
        swapDrafts={swapDrafts}
        onChangeSwapDraft={(participantId, modelId) => {
          setSwapDrafts((prev) => ({ ...prev, [participantId]: modelId }));
        }}
      />

      {budget != null && budget.budgetExhaustedWaiting ? (
        <BudgetWaitingControls
          budget={budget}
          extraBudget={extraBudget}
          busy={busy}
          onChangeExtraBudget={setExtraBudget}
          onApproveExtraBudget={() => {
            void onResumeMultiparty({ extraCallBudget: extraBudget, pauseResolution: 'retry' });
          }}
        />
      ) : null}

      <PauseResolutionActionsRow
        busy={busy}
        hasParticipantFailures={participantFailures.length > 0}
        hasPreparedSwaps={preparedSwaps.length > 0}
        onTriggerAction={triggerAction}
      />
    </section>
  );
}
