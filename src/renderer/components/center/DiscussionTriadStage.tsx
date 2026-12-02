import { useId, useState, type ReactElement } from 'react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { AlertIcon, AutoSparkIcon, CheckIcon } from '../icons/MonolineIcons';
import { DiscussionModelPicker } from './DiscussionModelPicker';
import { DiscussionSeatAssistantControl } from './DiscussionSeatAssistantControl';
import type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionDebaterRole,
} from './discussionAssistantConfig';
import {
  DiscussionEffectCallout,
  DiscussionEffectChipIcon,
} from './ModelEffectVisuals';
import {
  resolveDiscussionEffectChipTone,
  resolveDiscussionSeatTriggerTone,
  resolveMaxEffectVariant,
} from './modelEffectStyles';
import type { DiscussionParticipantRole } from './runDiscussion';

/** Seat copy (label, ethos, task) lives under `discussionRoom.role.*` / `discussionRoom.triad.*`. */
interface SeatDefinition {
  readonly role: DiscussionParticipantRole;
}

const DISCUSSION_SEATS: Readonly<Record<DiscussionParticipantRole, SeatDefinition>> = {
  moderator: { role: 'moderator' },
  a: { role: 'a' },
  b: { role: 'b' },
};

export interface DiscussionTriadStageProps {
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly turnCounts: Readonly<Record<DiscussionParticipantRole, number>>;
  readonly running: boolean;
  readonly concluded: boolean;
  readonly activeRole: DiscussionParticipantRole | null;
  readonly activeRoles?: readonly DiscussionParticipantRole[] | undefined;
  readonly activeStepElapsedLabel: string;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly onChangeModel: (role: DiscussionParticipantRole, model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (role: DiscussionParticipantRole, effect: string) => void;
  readonly onChangeAssistantCount?:
    | ((role: DiscussionDebaterRole, count: DiscussionAssistantCount) => void)
    | undefined;
  readonly onChangeAssistantModel?:
    | ((role: DiscussionDebaterRole, model: BenchmarkModelSpec) => void)
    | undefined;
  readonly onChangeAssistantEffect?:
    | ((role: DiscussionDebaterRole, effect: string) => void)
    | undefined;
}

function SeatStatusBadge({
  role,
  isSpeaking,
  isConcludedHighlight,
  turnCount,
  activeStepElapsedLabel,
}: {
  readonly role: DiscussionParticipantRole;
  readonly isSpeaking: boolean;
  readonly isConcludedHighlight: boolean;
  readonly turnCount: number;
  readonly activeStepElapsedLabel: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (isSpeaking) {
    return (
      <span
        data-testid={`discussion-seat-live-${role}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-soft)] text-[11px] font-semibold text-[var(--debate-butter-ink)]"
      >
        <span className="debate-spark-dot size-1.5 rounded-full bg-[var(--debate-butter-accent)]" />
        <AutoSparkIcon className="size-3 text-[var(--debate-butter-accent)]" />
        <span>{t('discussionRoom.triad.speaking')}</span>
        <span className="font-mono tabular-nums">{activeStepElapsedLabel}</span>
      </span>
    );
  }
  if (isConcludedHighlight) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] text-[11px] font-semibold text-[var(--debate-butter-ink)]">
        <AutoSparkIcon className="size-3 text-[var(--debate-butter-accent)]" />
        <span>{t('discussionRoom.triad.concluded')}</span>
      </span>
    );
  }
  if (turnCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] text-[11px] font-medium text-[var(--debate-butter-ink)]">
        <CheckIcon className="size-3 text-[var(--debate-butter-accent)]" />
        <span className="tabular-nums">{t('discussionRoom.triad.turnCount', { count: turnCount })}</span>
      </span>
    );
  }
  return null;
}

function SeatEffectSelector({
  seat,
  seatLabel,
  provider,
  effects,
  selectedEffect,
  running,
  effectBurstKey,
  reduceMotion,
  onSelectEffect,
}: {
  readonly seat: SeatDefinition;
  readonly seatLabel: string;
  readonly provider: ModelProviderFamilyTab;
  readonly effects: readonly string[];
  readonly selectedEffect: string;
  readonly running: boolean;
  readonly effectBurstKey: number;
  readonly reduceMotion: boolean;
  readonly onSelectEffect: (effect: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isUltraActive = selectedEffect === 'ultra';
  const isExtraActive = selectedEffect === 'extra';
  const maxVariant = resolveMaxEffectVariant(selectedEffect, provider);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center">
        <span className="text-[11px] font-semibold text-[var(--debate-ink)]">
          {t('discussionRoom.triad.effectHeading')}
        </span>
      </div>

      <div
        role="group"
        aria-label={t('discussionRoom.triad.effectGroup', { seat: seatLabel })}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        data-max={maxVariant ?? 'false'}
        className="ultra-slider-track extra-slider-track max-slider-track flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/85"
      >
        {effects.map((eff) => {
          const isSelected = selectedEffect === eff;
          const isUltraChip = eff === 'ultra';
          const isExtraChip = eff === 'extra';
          const chipMaxVariant = isSelected ? resolveMaxEffectVariant(eff, provider) : null;
          const effectTitle = formatNativeEffectTitle(eff);
          return (
            <button
              key={eff}
              type="button"
              disabled={running}
              aria-pressed={isSelected}
              aria-label={`${seatLabel} Effect ${effectTitle}`}
              data-ultra={isSelected && isUltraChip ? 'true' : 'false'}
              data-extra={isSelected && isExtraChip ? 'true' : 'false'}
              data-max={chipMaxVariant ?? 'false'}
              onClick={() => {
                onSelectEffect(eff);
              }}
              className={`relative inline-flex flex-1 min-w-0 items-center justify-center gap-1 px-2 py-1 rounded-lg font-mono text-[11px] text-center whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${resolveDiscussionEffectChipTone(eff, isSelected, provider)}`}
            >
              <DiscussionEffectChipIcon effect={eff} isSelected={isSelected} provider={provider} />
              <span>{effectTitle}</span>
            </button>
          );
        })}
      </div>

      <DiscussionEffectCallout
        testIdSuffix={seat.role}
        selectedEffect={selectedEffect}
        provider={provider}
        effectBurstKey={effectBurstKey}
        reduceMotion={reduceMotion}
      />
    </div>
  );
}

interface SeatNodeProps {
  readonly seat: SeatDefinition;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly turnCount: number;
  readonly isSpeaking: boolean;
  readonly isConcludedHighlight: boolean;
  readonly running: boolean;
  readonly concluded: boolean;
  readonly activeStepElapsedLabel: string;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onChangeAssistantCount?:
    | ((role: DiscussionDebaterRole, count: DiscussionAssistantCount) => void)
    | undefined;
  readonly onChangeAssistantModel?:
    | ((role: DiscussionDebaterRole, model: BenchmarkModelSpec) => void)
    | undefined;
  readonly onChangeAssistantEffect?:
    | ((role: DiscussionDebaterRole, effect: string) => void)
    | undefined;
}

function SeatNodeCard({
  seat,
  model,
  selectedEffect,
  turnCount,
  isSpeaking,
  isConcludedHighlight,
  running,
  concluded,
  activeStepElapsedLabel,
  availabilityMap,
  assistants,
  onChangeModel,
  onChangeEffect,
  onChangeAssistantCount,
  onChangeAssistantModel,
  onChangeAssistantEffect,
}: SeatNodeProps): ReactElement {
  const { t } = useTranslation();
  const seatLabel = t(`discussionRoom.role.${seat.role}`);
  const reduceMotion = useReducedMotion() === true;
  const [effectBurstKey, setEffectBurstKey] = useState(0);
  const isUltraActive = selectedEffect === 'ultra';
  const isExtraActive = selectedEffect === 'extra';
  const maxVariant = resolveMaxEffectVariant(selectedEffect, model.provider);
  const seatAvailability = availabilityMap?.get(model.id);
  const isSeatBlocked = seatAvailability !== undefined && !seatAvailability.usable;
  const triggerTone = resolveDiscussionSeatTriggerTone(selectedEffect, model.provider);

  const handleSelectEffect = (eff: string): void => {
    onChangeEffect(eff);
    if (eff === 'ultra' || eff === 'extra' || eff === 'max') {
      setEffectBurstKey((prev) => prev + 1);
    }
  };

  return (
    <div
      data-testid={`discussion-seat-${seat.role}`}
      data-speaking={isSpeaking ? 'true' : 'false'}
      data-ultra={isUltraActive ? 'true' : 'false'}
      data-extra={isExtraActive ? 'true' : 'false'}
      data-max={maxVariant ?? 'false'}
      className={`debate-harmony-card relative flex flex-col gap-3 p-4 rounded-2xl border transition-colors duration-200 ${triggerTone}`}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/85 text-xs font-semibold text-[var(--debate-ink)]">
              {seatLabel}
            </span>
            <span className="text-[11px] font-medium text-[var(--debate-muted)]">
              {t(`discussionRoom.triad.ethos.${seat.role}`)}
            </span>
          </div>

          <SeatStatusBadge
            role={seat.role}
            isSpeaking={isSpeaking}
            isConcludedHighlight={isConcludedHighlight}
            turnCount={turnCount}
            activeStepElapsedLabel={activeStepElapsedLabel}
          />
        </div>

        <p className="text-xs leading-relaxed text-[var(--debate-muted)]">
          {t(`discussionRoom.triad.task.${seat.role}`)}
        </p>
      </div>

      <div className="space-y-2">
        <DiscussionModelPicker
          label={seatLabel}
          model={model}
          disabled={running}
          availabilityMap={availabilityMap}
          onChange={(nextModel) => {
            onChangeModel(nextModel);
            if (
              nextModel.defaultEffect === 'ultra' ||
              nextModel.defaultEffect === 'extra' ||
              nextModel.defaultEffect === 'max'
            ) {
              setEffectBurstKey((prev) => prev + 1);
            }
          }}
        />

        {isSeatBlocked && seatAvailability.reasonText !== null ? (
          <div
            role="status"
            data-testid={`discussion-seat-blocked-${seat.role}`}
            className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-[11px] font-medium text-[var(--error)]"
          >
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 leading-snug">{seatAvailability.reasonText}</span>
          </div>
        ) : null}

        <SeatEffectSelector
          seat={seat}
          seatLabel={seatLabel}
          provider={model.provider}
          effects={model.effects}
          selectedEffect={selectedEffect}
          running={running}
          effectBurstKey={effectBurstKey}
          reduceMotion={reduceMotion}
          onSelectEffect={handleSelectEffect}
        />

        <DiscussionSeatAssistantControl
          role={seat.role}
          seatLabel={seatLabel}
          assistants={assistants}
          running={running}
          concluded={concluded}
          availabilityMap={availabilityMap}
          onChangeCount={onChangeAssistantCount}
          onChangeModel={onChangeAssistantModel}
          onChangeEffect={onChangeAssistantEffect}
        />
      </div>
    </div>
  );
}

function resolveBranchSignalClass(
  seatActive: boolean,
  branchHot: boolean,
  idleReverse: boolean,
): string {
  if (seatActive) {
    return 'debate-live-signal-reverse-fast';
  }
  if (branchHot) {
    return 'debate-live-signal-fast';
  }
  return idleReverse ? 'debate-live-signal-reverse' : 'debate-live-signal';
}

function TriadTopBridge({
  railGradientId,
  running,
  aActive,
  bActive,
  leftBranchHot,
  rightBranchHot,
}: {
  readonly railGradientId: string;
  readonly running: boolean;
  readonly aActive: boolean;
  readonly bActive: boolean;
  readonly leftBranchHot: boolean;
  readonly rightBranchHot: boolean;
}): ReactElement {
  const railUrl = `url(#${railGradientId})`;

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="discussion-live-t-bridge"
        className="relative hidden h-14 w-full select-none @2xl:block"
      >
        <svg
          viewBox="0 0 1000 56"
          preserveAspectRatio="none"
          fill="none"
          className="h-full w-full"
        >
          <defs>
            <linearGradient id={railGradientId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--debate-sage-accent)" />
              <stop offset="50%" stopColor="var(--debate-butter-accent)" />
              <stop offset="100%" stopColor="var(--debate-lavender-accent)" />
            </linearGradient>
          </defs>

          <path
            d="M 500 2 V 28 H 220 V 54"
            stroke={leftBranchHot ? railUrl : 'var(--debate-border)'}
            strokeWidth={leftBranchHot ? '2.2' : '1.75'}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M 500 2 V 28 H 780 V 54"
            stroke={rightBranchHot ? railUrl : 'var(--debate-border)'}
            strokeWidth={rightBranchHot ? '2.2' : '1.75'}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />

          <path
            d="M 500 2 V 28 H 220 V 54"
            pathLength={1}
            stroke={leftBranchHot ? 'var(--debate-butter-accent)' : railUrl}
            strokeWidth={leftBranchHot ? '3' : '2.2'}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className={resolveBranchSignalClass(aActive, leftBranchHot, false)}
          />
          <path
            d="M 500 2 V 28 H 780 V 54"
            pathLength={1}
            stroke={rightBranchHot ? 'var(--debate-butter-accent)' : railUrl}
            strokeWidth={rightBranchHot ? '3' : '2.2'}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className={resolveBranchSignalClass(bActive, rightBranchHot, true)}
          />
        </svg>

        <svg
          viewBox="0 0 12 12"
          fill="none"
          className="pointer-events-none absolute top-0.5 left-1/2 size-3 -translate-x-1/2 text-[var(--debate-border-active)]"
        >
          <path
            d="M2.5 7.5 6 3.5l3.5 4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span
          className={`pointer-events-none absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
            running
              ? 'border-[var(--debate-butter-accent)] bg-[var(--debate-butter-soft)]'
              : 'border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)]'
          }`}
        />
        <svg
          viewBox="0 0 12 12"
          fill="none"
          className="pointer-events-none absolute bottom-0.5 left-[22%] size-3 -translate-x-1/2 text-[var(--debate-sage-accent)]"
        >
          <path
            d="M2.5 4.5 6 8.5l3.5-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg
          viewBox="0 0 12 12"
          fill="none"
          className="pointer-events-none absolute bottom-0.5 left-[78%] size-3 -translate-x-1/2 text-[var(--debate-lavender-accent)]"
        >
          <path
            d="M2.5 4.5 6 8.5l3.5-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div aria-hidden="true" className="flex justify-center py-1 @2xl:hidden">
        <svg viewBox="0 0 24 28" fill="none" className="h-7 w-6">
          <path
            d="M12 2V26"
            stroke={running ? 'var(--debate-border-active)' : 'var(--debate-border)'}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M12 2V26"
            pathLength={1}
            stroke="var(--debate-butter-accent)"
            strokeWidth="2.6"
            strokeLinecap="round"
            className={running ? 'debate-live-signal-fast' : 'debate-live-signal'}
          />
        </svg>
      </div>
    </>
  );
}

function TriadPeerBridge({
  peerGradientId,
  peerBridgeHot,
}: {
  readonly peerGradientId: string;
  readonly peerBridgeHot: boolean;
}): ReactElement {
  const peerUrl = `url(#${peerGradientId})`;

  return (
    <div
      aria-hidden="true"
      data-testid="discussion-live-peer-bridge"
      className="relative hidden h-64 items-center justify-center select-none @2xl:flex"
    >
      <div className="relative flex h-10 w-full items-center">
        <svg
          viewBox="0 0 120 24"
          preserveAspectRatio="none"
          fill="none"
          className="h-6 w-full"
        >
          <defs>
            <linearGradient id={peerGradientId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--debate-sage-accent)" />
              <stop offset="50%" stopColor="var(--debate-butter-accent)" />
              <stop offset="100%" stopColor="var(--debate-lavender-accent)" />
            </linearGradient>
          </defs>
          <path
            d="M 4 12 H 116"
            stroke={peerBridgeHot ? peerUrl : 'var(--debate-border)'}
            strokeWidth={peerBridgeHot ? '2.2' : '1.75'}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M 4 12 H 116"
            pathLength={1}
            stroke={peerBridgeHot ? 'var(--debate-butter-accent)' : peerUrl}
            strokeWidth={peerBridgeHot ? '3' : '2.2'}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className={peerBridgeHot ? 'debate-live-signal-fast' : 'debate-live-signal'}
          />
          <path
            d="M 4 12 H 116"
            pathLength={1}
            stroke={peerUrl}
            strokeWidth="2"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className={peerBridgeHot ? 'debate-live-signal-reverse-fast' : 'debate-live-signal-reverse'}
          />
        </svg>

        <svg
          viewBox="0 0 12 12"
          fill="none"
          className="pointer-events-none absolute top-1/2 left-0.5 size-3 -translate-y-1/2 text-[var(--debate-sage-accent)]"
        >
          <path
            d="M7.5 2.5 3.5 6l4 3.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span
          className={`pointer-events-none absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
            peerBridgeHot
              ? 'border-[var(--debate-butter-accent)] bg-[var(--debate-butter-soft)]'
              : 'border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)]'
          }`}
        />
        <svg
          viewBox="0 0 12 12"
          fill="none"
          className="pointer-events-none absolute top-1/2 right-0.5 size-3 -translate-y-1/2 text-[var(--debate-lavender-accent)]"
        >
          <path
            d="M4.5 2.5 8.5 6l-4 3.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

function resolveEffectiveActiveRoles(
  activeRole: DiscussionParticipantRole | null,
  activeRoles: readonly DiscussionParticipantRole[] | undefined,
): readonly DiscussionParticipantRole[] {
  if (activeRoles !== undefined) {
    return activeRoles;
  }
  return activeRole !== null ? [activeRole] : [];
}

/**
 * Unified Triad Debate Topology Stage:
 * All three seats share one harmonized Sage Green + Pastel Lavender + Butter Yellow blend,
 * joined by continuous solid SVG lines with live flowing signal pulses.
 */
export function DiscussionTriadStage({
  models,
  effects,
  turnCounts,
  running,
  concluded,
  activeRole,
  activeRoles,
  activeStepElapsedLabel,
  availabilityMap,
  assistants,
  onChangeModel,
  onChangeEffect,
  onChangeAssistantCount,
  onChangeAssistantModel,
  onChangeAssistantEffect,
}: DiscussionTriadStageProps): ReactElement {
  const gradientPrefix = useId();
  const effectiveActiveRoles = resolveEffectiveActiveRoles(activeRole, activeRoles);
  const aActive = running && effectiveActiveRoles.includes('a');
  const bActive = running && effectiveActiveRoles.includes('b');
  const moderatorActive = running && effectiveActiveRoles.includes('moderator');

  return (
    <div
      data-testid="discussion-triad-stage"
      data-live={running ? 'true' : 'false'}
      className="w-full"
    >
      <div className="w-full @2xl:mx-auto @2xl:w-[46%]">
        <SeatNodeCard
          seat={DISCUSSION_SEATS.moderator}
          model={models.moderator}
          selectedEffect={effects.moderator}
          turnCount={turnCounts.moderator}
          isSpeaking={moderatorActive}
          isConcludedHighlight={!running && concluded}
          running={running}
          concluded={concluded}
          activeStepElapsedLabel={activeStepElapsedLabel}
          availabilityMap={availabilityMap}
          onChangeModel={(model) => {
            onChangeModel('moderator', model);
          }}
          onChangeEffect={(effect) => {
            onChangeEffect('moderator', effect);
          }}
        />
      </div>

      <TriadTopBridge
        railGradientId={`${gradientPrefix}-rail`}
        running={running}
        aActive={aActive}
        bActive={bActive}
        leftBranchHot={aActive || moderatorActive}
        rightBranchHot={bActive || moderatorActive}
      />

      <div
        data-testid="discussion-debater-grid"
        className="grid grid-cols-1 gap-3 @2xl:grid-cols-[44%_12%_44%] @2xl:items-start @2xl:gap-0"
      >
        <SeatNodeCard
          seat={DISCUSSION_SEATS.a}
          model={models.a}
          selectedEffect={effects.a}
          turnCount={turnCounts.a}
          isSpeaking={aActive}
          isConcludedHighlight={false}
          running={running}
          concluded={concluded}
          activeStepElapsedLabel={activeStepElapsedLabel}
          availabilityMap={availabilityMap}
          assistants={assistants}
          onChangeModel={(model) => {
            onChangeModel('a', model);
          }}
          onChangeEffect={(effect) => {
            onChangeEffect('a', effect);
          }}
          onChangeAssistantCount={onChangeAssistantCount}
          onChangeAssistantModel={onChangeAssistantModel}
          onChangeAssistantEffect={onChangeAssistantEffect}
        />

        <TriadPeerBridge
          peerGradientId={`${gradientPrefix}-peer`}
          peerBridgeHot={aActive || bActive}
        />

        <SeatNodeCard
          seat={DISCUSSION_SEATS.b}
          model={models.b}
          selectedEffect={effects.b}
          turnCount={turnCounts.b}
          isSpeaking={bActive}
          isConcludedHighlight={false}
          running={running}
          concluded={concluded}
          activeStepElapsedLabel={activeStepElapsedLabel}
          availabilityMap={availabilityMap}
          assistants={assistants}
          onChangeModel={(model) => {
            onChangeModel('b', model);
          }}
          onChangeEffect={(effect) => {
            onChangeEffect('b', effect);
          }}
          onChangeAssistantCount={onChangeAssistantCount}
          onChangeAssistantModel={onChangeAssistantModel}
          onChangeAssistantEffect={onChangeAssistantEffect}
        />
      </div>
    </div>
  );
}
