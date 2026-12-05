import { useState, type ReactElement, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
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
  formatNativeEffectTitle,
  getModelCatalogSnapshot,
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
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
import {
  formatPauseReasonLabel,
  resolveBudgetWaitingRound,
  type BudgetWaitingRound,
} from './discussionMultipartyConfig';
import { clampModelEffect } from './orchestrationPromptBuilders';
import {
  getActiveParticipantRoles,
  resolveSeatEffectFromMap,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
import type { DiscussionParticipantRole } from './runDiscussion';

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
  readonly initialModels: DiscussionModelsMap;
  readonly initialEffects: DiscussionEffectsMap;
  readonly quotaExhaustedRole: DiscussionParticipantRole | null;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly busy: boolean;
  readonly onResume: (
    models: DiscussionModelsMap,
    effects: DiscussionEffectsMap,
  ) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const [draftModels, setDraftModels] = useState<DiscussionModelsMap>(initialModels);
  const [draftEffects, setDraftEffects] = useState<DiscussionEffectsMap>(initialEffects);

  const roles = getActiveParticipantRoles(draftModels);
  const hasBlockedSeat = roles.some(
    (role) => availabilityMap?.get(resolveSeatModelFromMap(draftModels, role).id)?.usable === false,
  );

  const handleAutoSwapBlocked = (): void => {
    if (availabilityMap === undefined) {
      return;
    }
    const nextModels: {
      a: BenchmarkModelSpec;
      moderator: BenchmarkModelSpec;
      b: BenchmarkModelSpec;
      c?: BenchmarkModelSpec | undefined;
      d?: BenchmarkModelSpec | undefined;
      e?: BenchmarkModelSpec | undefined;
    } = { ...draftModels };
    const nextEffects: {
      a: string;
      moderator: string;
      b: string;
      c?: string | undefined;
      d?: string | undefined;
      e?: string | undefined;
    } = { ...draftEffects };
    for (const role of roles) {
      const seatModel = nextModels[role];
      if (seatModel === undefined) {
        continue;
      }
      const avail = availabilityMap.get(seatModel.id);
      const isTarget = (avail !== undefined && !avail.usable) || quotaExhaustedRole === role;
      if (!isTarget) {
        continue;
      }
      const replacement = pickReplacementUsableModel(
        modelCatalog.models,
        availabilityMap,
        new Set(),
      );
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
      aria-label={t('discussionRoom.recovery.ariaLabel')}
      data-testid="discussion-resume-recovery-bar"
      className="w-full space-y-3 rounded-2xl border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)]/70 p-4 text-left"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <AlertIcon className="size-4 shrink-0 text-[var(--debate-butter-accent)]" />
            <h3 className="text-sm font-bold tracking-tight text-[var(--debate-butter-ink)]">
              {t('discussionRoom.recovery.title')}
            </h3>
          </div>
          <p className="text-xs text-[var(--debate-butter-muted)]">
            {quotaExhaustedRole !== null
              ? t('discussionRoom.recovery.quotaExhausted', {
                  role: t(`discussionRoom.role.${quotaExhaustedRole}`),
                })
              : t(hasBlockedSeat ? 'discussionRoom.recovery.blockedSeat' : 'discussionRoom.recovery.idle')}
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
            <span>{t('discussionRoom.recovery.autoSwap')}</span>
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {roles.map((role) => {
          const isExhausted = quotaExhaustedRole === role;
          const seatModel = resolveSeatModelFromMap(draftModels, role);
          const seatEffect = clampModelEffect(
            seatModel,
            resolveSeatEffectFromMap(draftModels, draftEffects, role),
          );
          const roleLabel = t(`discussionRoom.role.${role}`);
          return (
            <div
              key={role}
              data-testid={`discussion-resume-seat-${role}`}
              className={`space-y-1.5 rounded-xl border bg-[var(--card)] p-2.5 ${
                isExhausted ? 'border-[var(--error)]/55' : 'border-[var(--card-border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-[var(--foreground)]">{roleLabel}</span>
                {isExhausted ? (
                  <span className="rounded-full bg-[var(--error-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--error)]">
                    {t('discussionRoom.recovery.limitReached')}
                  </span>
                ) : null}
              </div>

              <DiscussionModelPicker
                label={t('discussionRoom.recovery.pickerLabel', { role: roleLabel })}
                model={seatModel}
                disabled={busy}
                availabilityMap={availabilityMap}
                onChange={(nextModel) => {
                  setDraftModels((prev) => ({ ...prev, [role]: nextModel }));
                  setDraftEffects((prev) => ({ ...prev, [role]: nextModel.defaultEffect }));
                }}
              />

              <select
                aria-label={t('discussionRoom.recovery.effectLabel', { role: roleLabel })}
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
          <span>{t(busy ? 'discussionRoom.recovery.resuming' : 'discussionRoom.recovery.submit')}</span>
          <ArrowRightIcon className="size-3.5" />
        </button>
      </div>
    </section>
  );
}

export interface DiscussionMultipartyPauseBannerProps {
  readonly pauseReason?: string | null | undefined;
  /** Backend explanation of the pause (session `unavailableMessage`); preferred over the code label. */
  readonly pauseMessage?: string | null | undefined;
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
  const { t } = useTranslation();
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
                {t('discussionRoom.pause.incompatibleTitle')}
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
            <span>{t(busy ? 'discussionRoom.pause.forking' : 'discussionRoom.pause.fork')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function buildParticipantModelSwaps(
  participantFailures: readonly DiscussionParticipantFailure[],
  swapDrafts: Readonly<Record<string, string>>,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): readonly ParticipantModelSwapInput[] {
  const swaps: ParticipantModelSwapInput[] = [];
  for (const failure of participantFailures) {
    const selectedModelId = swapDrafts[failure.participantId];
    if (selectedModelId === undefined || selectedModelId.length === 0) {
      continue;
    }
    const catalogModel: BenchmarkModelSpec | undefined = catalog.modelsById.get(selectedModelId);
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
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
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
                    {t('discussionRoom.pause.quotaExhausted')}
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-[var(--muted-foreground)]">{failure.message}</p>
            </div>

            <select
              aria-label={t('discussionRoom.pause.swapSelectLabel', { id: failure.participantId })}
              data-testid={`discussion-failure-swap-select-${failure.participantId}`}
              value={swapDrafts[failure.participantId] ?? ''}
              onChange={(event) => {
                onChangeSwapDraft(failure.participantId, event.target.value);
              }}
              className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs text-[var(--foreground)]"
            >
              <option value="">{t('discussionRoom.pause.swapPlaceholder')}</option>
              {modelCatalog.models.map((model) => (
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

const MIN_EXTRA_BUDGET = 1;
const MAX_EXTRA_BUDGET = 128;

function clampExtraBudget(value: number): number {
  return Math.min(MAX_EXTRA_BUDGET, Math.max(MIN_EXTRA_BUDGET, value));
}

function BudgetWaitingChoices({
  budget,
  busy,
  onResume,
}: {
  readonly budget: DiscussionBudgetState;
  readonly busy: boolean;
  readonly onResume: (request: ResumeDiscussionSessionRequest) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  // Pre-filled with the backend's minimum; the parent re-mounts this when the waiting round changes.
  const [extraBudget, setExtraBudget] = useState<number>(() =>
    clampExtraBudget(budget.requiredExtraCallsMin ?? 4),
  );
  // Without a waiting round the backend cannot "skip" anything, so offer a plain retry instead.
  const canSkip = budget.waitingPhaseId != null;
  // Declining a follow-up epoch ends the session; declining another optional round continues to the conclusion.
  const skipLabelKey =
    resolveBudgetWaitingRound(budget.waitingPhaseId) === 'followUp'
      ? 'discussionRoom.pause.skipBudgetEnd'
      : 'discussionRoom.pause.skipBudget';
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2">
      <span className="text-xs font-medium text-[var(--foreground)]">
        {t('discussionRoom.pause.extraBudgetRange', {
          min: String(budget.requiredExtraCallsMin ?? 1),
          max: String(budget.requiredExtraCallsMax ?? 12),
        })}
      </span>
      <input
        type="number"
        aria-label={t('discussionRoom.pause.extraBudgetLabel')}
        data-testid="discussion-extra-budget-input"
        min={MIN_EXTRA_BUDGET}
        max={MAX_EXTRA_BUDGET}
        value={extraBudget}
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10);
          if (Number.isFinite(parsed) && parsed >= MIN_EXTRA_BUDGET) {
            setExtraBudget(clampExtraBudget(parsed));
          }
        }}
        className="w-20 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-center font-mono text-xs tabular-nums"
      />
      <button
        type="button"
        disabled={busy}
        data-testid="discussion-approve-extra-budget-btn"
        onClick={() => {
          void onResume({ extraCallBudget: extraBudget, pauseResolution: 'retry' });
        }}
        className={`${TW_BTN_PRIMARY} px-3 py-1`}
      >
        <PlayIcon className="size-3.5" />
        <span>{t('discussionRoom.pause.approveBudget', { count: extraBudget })}</span>
      </button>
      <button
        type="button"
        disabled={busy}
        data-testid={canSkip ? 'discussion-skip-extra-budget-btn' : 'discussion-pause-action-retry'}
        onClick={() => {
          void onResume({ pauseResolution: 'retry' });
        }}
        className={`${TW_BTN_PRIMARY} px-3 py-1`}
      >
        <ArrowRightIcon className="size-3.5" />
        <span>{t(canSkip ? skipLabelKey : 'discussionRoom.pause.retry')}</span>
      </button>
    </div>
  );
}

function buildPauseResolutionRequest(
  action: DiscussionPauseResolutionAction,
  preparedSwaps: readonly ParticipantModelSwapInput[],
): ResumeDiscussionSessionRequest {
  const swaps = action === 'swap_model_and_resume' ? preparedSwaps : [];
  return {
    pauseResolution: action,
    ...(swaps.length > 0 ? { participantModelSwaps: swaps } : {}),
  };
}

function PauseResolutionActionsRow({
  busy,
  isBudgetWaiting,
  hasParticipantFailures,
  hasPreparedSwaps,
  onTriggerAction,
}: {
  readonly busy: boolean;
  /** Budget choices replace retry / defer: the defer action has no distinct meaning there. */
  readonly isBudgetWaiting: boolean;
  readonly hasParticipantFailures: boolean;
  readonly hasPreparedSwaps: boolean;
  readonly onTriggerAction: (action: DiscussionPauseResolutionAction) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {isBudgetWaiting ? null : (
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
          <span>{t('discussionRoom.pause.retry')}</span>
        </button>
      )}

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
          <span>{t('discussionRoom.pause.swapResume')}</span>
        </button>
      ) : null}

      {isBudgetWaiting ? null : (
        <button
          type="button"
          disabled={busy}
          data-testid="discussion-pause-action-defer"
          onClick={() => {
            onTriggerAction('defer_obligation_and_continue');
          }}
          className={TW_BTN_SECONDARY}
        >
          <span>{t('discussionRoom.pause.defer')}</span>
        </button>
      )}

      <button
        type="button"
        disabled={busy}
        data-testid="discussion-pause-action-finish-partial"
        onClick={() => {
          onTriggerAction('finish_partial');
        }}
        className={TW_BTN_SECONDARY}
      >
        <span>{t('discussionRoom.pause.finishPartial')}</span>
      </button>
    </div>
  );
}

function resolvePauseBody(
  pauseMessage: string | null | undefined,
  pauseReason: string | null | undefined,
): string | null {
  const message = pauseMessage?.trim() ?? '';
  if (message.length > 0) {
    return message;
  }
  const reason = pauseReason?.trim() ?? '';
  return reason.length > 0 ? formatPauseReasonLabel(reason) : null;
}

function PauseBannerTitle({
  isBudgetWaiting,
  round,
}: {
  readonly isBudgetWaiting: boolean;
  readonly round: BudgetWaitingRound | null;
}): ReactElement {
  const { t } = useTranslation();
  let title = t('discussionRoom.pause.pausedTitle');
  if (isBudgetWaiting) {
    title =
      round === null
        ? t('discussionRoom.pause.budgetQuestionTitle')
        : t('discussionRoom.pause.budgetQuestionRoundTitle', {
            round: t(`discussionRoom.pause.round.${round}`),
          });
  }
  return <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>;
}

export function DiscussionMultipartyPauseBanner({
  pauseReason,
  pauseMessage,
  participantFailures,
  budget,
  spec,
  busy,
  onResumeMultiparty,
  incompatibleResumeError = null,
  forkBusy = false,
  onForkWithCurrentPromptBundle,
}: DiscussionMultipartyPauseBannerProps): ReactElement | null {
  const { t } = useTranslation();
  const [swapDrafts, setSwapDrafts] = useState<Readonly<Record<string, string>>>({});
  const isBudgetWaiting = budget?.budgetExhaustedWaiting === true;
  const waitingPhaseId = budget?.waitingPhaseId ?? null;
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
    void onResumeMultiparty(buildPauseResolutionRequest(action, preparedSwaps));
  };
  const pauseBody = resolvePauseBody(pauseMessage, pauseReason);

  return (
    <section
      role="region"
      aria-label={t('discussionRoom.pause.regionLabel')}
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
            <PauseBannerTitle
              isBudgetWaiting={isBudgetWaiting}
              round={resolveBudgetWaitingRound(waitingPhaseId)}
            />
            {pauseBody !== null ? (
              <p className="text-xs leading-relaxed whitespace-pre-wrap break-words text-[var(--muted-foreground)]">
                {pauseBody}
              </p>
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

      {budget != null && isBudgetWaiting ? (
        <BudgetWaitingChoices
          key={`${waitingPhaseId ?? ''}:${String(budget.requiredExtraCallsMin)}`}
          budget={budget}
          busy={busy}
          onResume={onResumeMultiparty}
        />
      ) : null}

      <PauseResolutionActionsRow
        busy={busy}
        isBudgetWaiting={isBudgetWaiting}
        hasParticipantFailures={participantFailures.length > 0}
        hasPreparedSwaps={preparedSwaps.length > 0}
        onTriggerAction={triggerAction}
      />
    </section>
  );
}
