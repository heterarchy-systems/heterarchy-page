import { useId, useState, type ReactElement } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { ModelAvailability } from '../../config/modelAvailability';
import { formatNativeEffectTitle, type BenchmarkModelSpec } from '../../config/modelCatalog';
import { AlertIcon, AutoSparkIcon, CheckIcon } from '../icons/MonolineIcons';
import { DiscussionModelPicker } from './DiscussionModelPicker';
import { DiscussionSeatAssistantControl } from './DiscussionSeatAssistantControl';
import type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionDebaterRole,
} from './discussionAssistantConfig';
import { ExtraQuantumResonanceIcon, UltraHyperReasoningIcon } from './ModelEffectPicker';
import type { DiscussionParticipantRole } from './runDiscussion';

interface SeatDefinition {
  readonly role: DiscussionParticipantRole;
  readonly label: string;
  readonly ethos: string;
  readonly task: string;
}

const DISCUSSION_SEATS: Readonly<Record<DiscussionParticipantRole, SeatDefinition>> = {
  moderator: {
    role: 'moderator',
    label: '중재자',
    ethos: '균형과 중재',
    task: '쟁점을 짚고 다음 질문을 정합니다.',
  },
  a: {
    role: 'a',
    label: '참가자 A',
    ethos: '제안과 논리',
    task: '해결안을 제안하고 전제를 밝힙니다.',
  },
  b: {
    role: 'b',
    label: '참가자 B',
    ethos: '경청과 대안',
    task: '다른 관점에서 검토하고 대안을 제시합니다.',
  },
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
  if (isSpeaking) {
    return (
      <span
        data-testid={`discussion-seat-live-${role}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-soft)] text-[11px] font-semibold text-[var(--debate-butter-ink)]"
      >
        <span className="debate-spark-dot size-1.5 rounded-full bg-[var(--debate-butter-accent)]" />
        <AutoSparkIcon className="size-3 text-[var(--debate-butter-accent)]" />
        <span>발언 작성 중</span>
        <span className="font-mono tabular-nums">{activeStepElapsedLabel}</span>
      </span>
    );
  }
  if (isConcludedHighlight) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] text-[11px] font-semibold text-[var(--debate-butter-ink)]">
        <AutoSparkIcon className="size-3 text-[var(--debate-butter-accent)]" />
        <span>결론 정리 완료</span>
      </span>
    );
  }
  if (turnCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] text-[11px] font-medium text-[var(--debate-butter-ink)]">
        <CheckIcon className="size-3 text-[var(--debate-butter-accent)]" />
        <span className="font-mono tabular-nums">발언 {String(turnCount)}회</span>
      </span>
    );
  }
  return null;
}

function SeatEffectCallout({
  role,
  selectedEffect,
  effectBurstKey,
  reduceMotion,
}: {
  readonly role: DiscussionParticipantRole;
  readonly selectedEffect: string;
  readonly effectBurstKey: number;
  readonly reduceMotion: boolean;
}): ReactElement | null {
  const entranceInitial = reduceMotion ? false : ({ opacity: 0, y: -4, scale: 0.98 } as const);

  if (selectedEffect === 'ultra') {
    return (
      <motion.div
        key={`ultra-${role}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-ultra-effect-${role}`}
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between overflow-hidden gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)]"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <UltraHyperReasoningIcon className="size-3.5 shrink-0 text-[var(--full-access-purple)]" />
          <span
            data-ultra="true"
            className="ultra-purple-text truncate font-mono text-[11px] font-bold tracking-tight"
          >
            ULTRA 과추론 활성
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
          Hyper Reasoning
        </span>
      </motion.div>
    );
  }

  if (selectedEffect === 'extra') {
    return (
      <motion.div
        key={`extra-${role}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-extra-effect-${role}`}
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between overflow-hidden gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--link)]/45 bg-[var(--link-soft)]"
      >
        <svg
          viewBox="0 0 240 28"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
        >
          <path
            className="extra-quantum-wave-1"
            d="M -20 14 Q 10 4, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
            fill="none"
            stroke="var(--extra-emerald)"
            strokeWidth="1.5"
          />
          <path
            className="extra-quantum-wave-2"
            d="M -20 14 Q 10 24, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
            fill="none"
            stroke="var(--extra-cyan)"
            strokeWidth="1.5"
          />
        </svg>
        <span className="relative z-10 inline-flex min-w-0 items-center gap-1.5">
          <ExtraQuantumResonanceIcon className="size-3.5 shrink-0 text-[var(--link)]" />
          <span
            data-extra="true"
            className="extra-neon-text truncate font-mono text-[11px] font-bold tracking-tight"
          >
            EXTRA HIGH 심층 추론
          </span>
        </span>
        <span className="relative z-10 shrink-0 font-mono text-[11px] font-semibold text-[var(--link)]">
          Quantum Resonance
        </span>
      </motion.div>
    );
  }

  return null;
}

function resolveEffectChipTone(eff: string, isSelected: boolean): string {
  if (isSelected) {
    return eff === 'ultra' || eff === 'extra'
      ? 'effect-slider-fill font-bold text-[var(--card)]'
      : 'bg-[var(--debate-ink)] font-semibold text-[var(--card)]';
  }
  if (eff === 'ultra') {
    return 'font-semibold text-[var(--full-access-purple)] hover:bg-[var(--full-access-purple-soft)]';
  }
  if (eff === 'extra') {
    return 'font-semibold text-[var(--link)] hover:bg-[var(--link-soft)]';
  }
  return 'font-medium text-[var(--debate-muted)] hover:bg-[var(--secondary)] hover:text-[var(--debate-ink)]';
}

function SeatEffectSelector({
  seat,
  effects,
  selectedEffect,
  running,
  effectBurstKey,
  reduceMotion,
  onSelectEffect,
}: {
  readonly seat: SeatDefinition;
  readonly effects: readonly string[];
  readonly selectedEffect: string;
  readonly running: boolean;
  readonly effectBurstKey: number;
  readonly reduceMotion: boolean;
  readonly onSelectEffect: (effect: string) => void;
}): ReactElement {
  const isUltraActive = selectedEffect === 'ultra';
  const isExtraActive = selectedEffect === 'extra';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center">
        <span className="text-[11px] font-semibold text-[var(--debate-ink)]">
          추론 강도 (Effect)
        </span>
      </div>

      <div
        role="group"
        aria-label={`${seat.label} Effect 설정`}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        className="ultra-slider-track extra-slider-track flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/85"
      >
        {effects.map((eff) => {
          const isSelected = selectedEffect === eff;
          const isUltraChip = eff === 'ultra';
          const isExtraChip = eff === 'extra';
          const effectTitle = formatNativeEffectTitle(eff);
          return (
            <button
              key={eff}
              type="button"
              disabled={running}
              aria-pressed={isSelected}
              aria-label={`${seat.label} Effect ${effectTitle}`}
              data-ultra={isSelected && isUltraChip ? 'true' : 'false'}
              data-extra={isSelected && isExtraChip ? 'true' : 'false'}
              onClick={() => {
                onSelectEffect(eff);
              }}
              className={`relative inline-flex flex-1 min-w-0 items-center justify-center gap-1 px-2 py-1 rounded-lg font-mono text-[11px] text-center whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${resolveEffectChipTone(eff, isSelected)}`}
            >
              {isSelected && isUltraChip ? (
                <UltraHyperReasoningIcon className="size-3 shrink-0 text-[var(--card)]" />
              ) : isSelected && isExtraChip ? (
                <ExtraQuantumResonanceIcon className="size-3 shrink-0 text-[var(--card)]" />
              ) : null}
              <span>{effectTitle}</span>
            </button>
          );
        })}
      </div>

      <SeatEffectCallout
        role={seat.role}
        selectedEffect={selectedEffect}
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
  const reduceMotion = useReducedMotion() === true;
  const [effectBurstKey, setEffectBurstKey] = useState(0);
  const isUltraActive = selectedEffect === 'ultra';
  const isExtraActive = selectedEffect === 'extra';
  const seatAvailability = availabilityMap?.get(model.id);
  const isSeatBlocked = seatAvailability !== undefined && !seatAvailability.usable;
  const triggerTone = isUltraActive
    ? 'ultra-trigger-pill'
    : isExtraActive
      ? 'extra-trigger-pill'
      : '';

  const handleSelectEffect = (eff: string): void => {
    onChangeEffect(eff);
    if (eff === 'ultra' || eff === 'extra') {
      setEffectBurstKey((prev) => prev + 1);
    }
  };

  return (
    <div
      data-testid={`discussion-seat-${seat.role}`}
      data-speaking={isSpeaking ? 'true' : 'false'}
      data-ultra={isUltraActive ? 'true' : 'false'}
      data-extra={isExtraActive ? 'true' : 'false'}
      className={`debate-harmony-card relative flex flex-col gap-3 p-4 rounded-2xl border transition-colors duration-200 ${triggerTone}`}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/85 text-xs font-semibold text-[var(--debate-ink)]">
              {seat.label}
            </span>
            <span className="text-[11px] font-medium text-[var(--debate-muted)]">
              {seat.ethos}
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
          {seat.task}
        </p>
      </div>

      <div className="space-y-2">
        <DiscussionModelPicker
          label={seat.label}
          model={model}
          disabled={running}
          availabilityMap={availabilityMap}
          onChange={(nextModel) => {
            onChangeModel(nextModel);
            if (nextModel.defaultEffect === 'ultra' || nextModel.defaultEffect === 'extra') {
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
          effects={model.effects}
          selectedEffect={selectedEffect}
          running={running}
          effectBurstKey={effectBurstKey}
          reduceMotion={reduceMotion}
          onSelectEffect={handleSelectEffect}
        />

        <DiscussionSeatAssistantControl
          role={seat.role}
          seatLabel={seat.label}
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
