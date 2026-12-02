import type { ReactElement, ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { ExecutionModelMode } from '../../config/executionModelMode';
import { AntigravityBadgeIcon, ClaudeBadgeIcon, CodexBadgeIcon, ProfilesIcon } from '../icons/MonolineIcons';

export interface SwarmCollaborationStageProps {
  readonly maxAgents: number;
  readonly mode?: ExecutionModelMode | undefined;
  readonly burstKey?: number | undefined;
  readonly compact?: boolean | undefined;
  readonly rightAction?: ReactNode | undefined;
}

interface RunnerSpec {
  readonly id: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly startX: number;
  readonly startY: number;
  readonly delay: number;
  readonly linkPath: string;
  readonly packetVariant: 'a' | 'b';
  readonly bobVariant: 'primary' | 'alt';
  readonly trailDir: -1 | 1;
}

const PANORAMIC_RUNNERS: readonly RunnerSpec[] = [
  {
    id: 'wing-left-outer',
    targetX: 62,
    targetY: 46,
    startX: -48,
    startY: 58,
    delay: 0.03,
    linkPath: 'M 74 44 C 132 22, 186 28, 224 40',
    packetVariant: 'a',
    bobVariant: 'primary',
    trailDir: -1,
  },
  {
    id: 'wing-left-mid',
    targetX: 126,
    targetY: 26,
    startX: 4,
    startY: 48,
    delay: 0.09,
    linkPath: 'M 138 28 C 174 28, 198 34, 226 39',
    packetVariant: 'b',
    bobVariant: 'alt',
    trailDir: -1,
  },
  {
    id: 'wing-left-inner',
    targetX: 184,
    targetY: 54,
    startX: 74,
    startY: 68,
    delay: 0.14,
    linkPath: 'M 196 51 C 210 47, 218 45, 228 43',
    packetVariant: 'a',
    bobVariant: 'primary',
    trailDir: -1,
  },
  {
    id: 'wing-right-inner',
    targetX: 416,
    targetY: 54,
    startX: 526,
    startY: 68,
    delay: 0.14,
    linkPath: 'M 404 51 C 390 47, 382 45, 372 43',
    packetVariant: 'b',
    bobVariant: 'alt',
    trailDir: 1,
  },
  {
    id: 'wing-right-mid',
    targetX: 474,
    targetY: 26,
    startX: 596,
    startY: 48,
    delay: 0.09,
    linkPath: 'M 462 28 C 426 28, 402 34, 374 39',
    packetVariant: 'a',
    bobVariant: 'primary',
    trailDir: 1,
  },
  {
    id: 'wing-right-outer',
    targetX: 538,
    targetY: 46,
    startX: 648,
    startY: 58,
    delay: 0.03,
    linkPath: 'M 526 44 C 468 22, 414 28, 376 40',
    packetVariant: 'b',
    bobVariant: 'alt',
    trailDir: 1,
  },
];

const MODE_VISUALS: Readonly<Record<ExecutionModelMode, {
  readonly title: string;
  readonly Icon: typeof ProfilesIcon;
}>> = {
  gpt: { title: 'GPT Swarm', Icon: CodexBadgeIcon },
  gemini: { title: 'Gemini Swarm', Icon: AntigravityBadgeIcon },
  claude: { title: 'Claude Swarm', Icon: ClaudeBadgeIcon },
  mixed: { title: 'Swarm', Icon: ProfilesIcon },
};

export function SwarmCollaborationStage({
  maxAgents,
  mode = 'mixed',
  burstKey = 1,
  compact = false,
  rightAction,
}: SwarmCollaborationStageProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const { title, Icon } = MODE_VISUALS[mode];
  if (compact) {
    return (
      <div
        data-testid="swarm-collaboration-stage"
        data-burst={burstKey > 0 ? 'true' : 'false'}
        data-swarm-theme={mode}
        className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border swarm-emerald-stage-card"
      >
        {mode === 'mixed' ? null : <Icon className="size-4 text-[var(--swarm-ink)]" />}
        <span className="swarm-emerald-wordmark text-sm font-extrabold tracking-tight">{title}</span>
        <span
          data-testid="swarm-rally-budget-pill"
          className="px-2 py-0.5 rounded-lg bg-[var(--card)]/85 text-[var(--swarm-ink)] text-[11px] font-semibold tabular-nums"
        >
          {t('swarm.stage.budgetCompact', { max: maxAgents })}
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="swarm-collaboration-stage"
      data-burst={burstKey > 0 ? 'true' : 'false'}
      data-swarm-theme={mode}
      className="swarm-emerald-stage-card relative w-full rounded-xl border px-3.5 py-2.5 overflow-hidden space-y-1.5"
    >
      {/* Top status bar overlaid cleanly inside the emerald stage */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[var(--swarm-accent)] shrink-0" />
          <span
            data-testid="swarm-rally-budget-pill"
            className="text-[11px] font-semibold text-[var(--swarm-ink)] tabular-nums truncate"
          >
            {t('swarm.stage.budgetFull', { max: maxAgents })}
          </span>
        </div>
        {rightAction !== undefined ? <div className="shrink-0">{rightAction}</div> : null}
      </div>

      {/* Panoramic Multi-Agent Collaboration Canvas + Center `Swarm` Wordmark */}
      <div className="relative w-full h-18 flex items-center justify-center">
        <svg
          key={`swarm-panoramic-rally-${String(burstKey)}`}
          viewBox="0 0 600 76"
          fill="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          {/* Peer-to-peer outer collaboration arcs */}
          <motion.path
            d="M 126 26 Q 300 -4, 474 26"
            stroke="var(--swarm-ink)"
            strokeWidth="1.1"
            strokeDasharray="3 3"
            strokeOpacity="0.35"
            initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.4 }}
            transition={{ duration: 0.55, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M 184 54 Q 300 74, 416 54"
            stroke="var(--swarm-ink)"
            strokeWidth="1.1"
            strokeDasharray="3 3"
            strokeOpacity="0.35"
            initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.4 }}
            transition={{ duration: 0.55, delay: 0.38, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Collaboration mesh links + live shuttling signal packets */}
          {PANORAMIC_RUNNERS.map((runner) => (
            <g key={`mesh-${runner.id}`}>
              <motion.path
                d={runner.linkPath}
                stroke="var(--swarm-ink)"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeOpacity="0.38"
                initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.42 }}
                transition={{
                  duration: 0.34,
                  delay: runner.delay + 0.28,
                  ease: [0.22, 1, 0.36, 1],
                }}
              />
              <path
                d={runner.linkPath}
                pathLength="1"
                stroke="var(--swarm-accent)"
                strokeWidth="2.4"
                strokeLinecap="round"
                className={
                  runner.packetVariant === 'a'
                    ? 'swarm-collab-packet-a'
                    : 'swarm-collab-packet-b'
                }
              />
            </g>
          ))}

          {/* Expanding emerald arrival aura around center `Swarm` hub */}
          <motion.ellipse
            cx="300"
            cy="40"
            rx="76"
            ry="24"
            stroke="var(--swarm-accent)"
            strokeWidth="1.35"
            initial={reduceMotion ? false : { scale: 0.5, opacity: 0 }}
            animate={reduceMotion ? { opacity: 0 } : { scale: [0.55, 1.16], opacity: [0, 0.65, 0] }}
            transition={{ duration: 0.72, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: '300px 40px' }}
          />

          {/* 6 Collaborator Agents Dashing In & Bobbing in Active Sync */}
          {PANORAMIC_RUNNERS.map((runner) => {
            const dx = runner.startX - runner.targetX;
            const dy = runner.startY - runner.targetY;
            return (
              <motion.g
                key={runner.id}
                data-swarm-runner={runner.id}
                initial={reduceMotion ? false : { x: dx, y: dy, opacity: 0, scale: 0.68 }}
                animate={reduceMotion ? { x: 0, y: 0, opacity: 1, scale: 1 } : {
                  x: [dx, dx * 0.18, 0],
                  y: [dy, -4.5, 0],
                  opacity: [0, 1, 1],
                  scale: [0.68, 1.1, 1],
                }}
                transition={{
                  duration: 0.5,
                  delay: runner.delay,
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{
                  transformOrigin: `${String(runner.targetX)}px ${String(runner.targetY)}px`,
                }}
              >
                {/* Sprint speed-lines on arrival */}
                <motion.path
                  d={
                    runner.trailDir === -1
                      ? `M ${String(runner.targetX - 20)} ${String(runner.targetY - 2)} h 8 M ${String(runner.targetX - 16)} ${String(runner.targetY + 3)} h 6`
                      : `M ${String(runner.targetX + 12)} ${String(runner.targetY - 2)} h 8 M ${String(runner.targetX + 10)} ${String(runner.targetY + 3)} h 6`
                  }
                  stroke="var(--swarm-accent)"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  initial={reduceMotion ? false : { opacity: 0.85 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.42, delay: runner.delay + 0.16 }}
                />

                <g
                  className={
                    runner.bobVariant === 'primary'
                      ? 'swarm-agent-idle-bob'
                      : 'swarm-agent-idle-bob-alt'
                  }
                >
                  <circle
                    cx={runner.targetX}
                    cy={runner.targetY}
                    r="10.5"
                    fill="var(--card)"
                    stroke="var(--swarm-accent)"
                    strokeWidth="1.5"
                  />
                  <g data-swarm-agent-icon={mode} className="text-[var(--swarm-ink)]">
                    <AnimatePresence initial={false}>
                      <motion.g
                        key={mode}
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.76 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.76 }}
                        transition={{ duration: reduceMotion ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
                        style={{ transformOrigin: `${String(runner.targetX)}px ${String(runner.targetY)}px` }}
                      >
                        <svg x={runner.targetX - 8} y={runner.targetY - 8} width={16} height={16}>
                          <Icon className="size-full" />
                        </svg>
                      </motion.g>
                    </AnimatePresence>
                  </g>
                </g>
              </motion.g>
            );
          })}
        </svg>

        {/* Center Luminous `Swarm` Hub Pill & Wordmark */}
        <motion.div
          key={`swarm-center-badge-${String(burstKey)}`}
          initial={reduceMotion ? false : { scale: 0.78, opacity: 0, y: 6 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24, delay: 0.06 }}
          className="relative z-10 inline-flex flex-col items-center px-5 py-1.5 rounded-2xl border border-[var(--swarm-border)] bg-[var(--card)]/92 shadow-[var(--shadow-composer)]"
        >
          <span className="swarm-emerald-wordmark text-lg font-extrabold tracking-tight leading-tight">
            {title}
          </span>
          <span className="text-[11px] font-medium text-[var(--swarm-ink)] leading-tight">
            {t('swarm.stage.ready')}
          </span>
        </motion.div>
      </div>
    </div>
  );
}
