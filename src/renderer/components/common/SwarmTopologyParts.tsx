import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  SwarmOrbitRing,
  SwarmTopologyBadge,
  SwarmTopologyEdge,
  SwarmTopologyNode,
  SwarmTopologyPoint,
} from './swarmTopologyLayout';
import { swarmStateLabelKey } from './swarmStateLabels';

function MemberRoleIcon({ roleKind }: { readonly roleKind: SwarmTopologyNode['roleKind'] }): ReactElement {
  if (roleKind === 'COORDINATOR') {
    return (
      <svg
        viewBox="0 0 14 14"
        fill="none"
        className="size-3.5 shrink-0"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="1.75" />
        <circle cx="7" cy="2.1" r="1.15" />
        <circle cx="11.3" cy="9.6" r="1.15" />
        <circle cx="2.7" cy="9.6" r="1.15" />
        <path d="M7 3.25v2M10.25 9 8.5 7.95M3.75 9 5.5 7.95" />
      </svg>
    );
  }
  if (roleKind === 'VERIFIER') {
    return (
      <svg
        viewBox="0 0 14 14"
        fill="none"
        className="size-3.5 shrink-0"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 1.75 11.5 3.4v3.35c0 2.65-1.85 4.65-4.5 5.5-2.65-.85-4.5-2.85-4.5-5.5V3.4L7 1.75Z" />
        <path d="m5.15 7.05 1.3 1.3 2.55-2.65" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 14 14"
      fill="none"
      className="size-3.5 shrink-0"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 4.25 1.75 7 4.5 9.75M9.5 4.25 12.25 7 9.5 9.75M7.9 2.75 6.1 11.25" />
    </svg>
  );
}

function resolveProviderDotColor(modelLabel: string): string {
  const lower = modelLabel.toLowerCase();
  if (lower.includes('claude')) {
    return '#c26d3a';
  }
  if (lower.includes('gemini')) {
    return '#2563eb';
  }
  if (lower.includes('gpt') || lower.includes('codex')) {
    return '#0f766e';
  }
  return 'var(--muted-foreground)';
}

function resolveStateStyles(state: SwarmTopologyNode['stateLabel']): {
  readonly dotClass: string;
  readonly badgeClass: string;
} {
  if (state === 'WORKING' || state === 'WAKE_QUEUED') {
    return {
      dotClass: 'bg-[var(--link)]',
      badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
    };
  }
  if (state === 'SUSPENDED_QUOTA') {
    return {
      dotClass: 'bg-[var(--warning)]',
      badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    };
  }
  if (state === 'COMPLETED') {
    return {
      dotClass: 'bg-[var(--success)]',
      badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    };
  }
  if (state === 'KILLED') {
    return {
      dotClass: 'bg-[var(--error)]',
      badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    };
  }
  return {
    dotClass: 'bg-[var(--success)]',
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  };
}

function resolveRoleChipClass(roleKind: SwarmTopologyNode['roleKind']): string {
  if (roleKind === 'COORDINATOR') {
    return 'bg-[var(--link-soft)] text-[var(--link)]';
  }
  if (roleKind === 'VERIFIER') {
    return 'bg-[var(--warning-soft)] text-[var(--warning)]';
  }
  return 'bg-[var(--secondary)] text-[var(--muted-foreground)]';
}

function RunningPodOutline({
  nodeId,
  isHub,
}: {
  readonly nodeId: string;
  readonly isHub: boolean;
}): ReactElement {
  return (
    <svg
      data-testid={`swarm-node-running-outline-${nodeId}`}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      <rect
        x="0.5"
        y="0.5"
        width="calc(100% - 1px)"
        height="calc(100% - 1px)"
        rx={isHub ? '15.5' : '11.5'}
        fill="none"
        stroke="color-mix(in srgb, var(--link) 32%, var(--border))"
        strokeWidth="1.25"
      />
      <rect
        x="0.5"
        y="0.5"
        width="calc(100% - 1px)"
        height="calc(100% - 1px)"
        rx={isHub ? '15.5' : '11.5'}
        pathLength={100}
        fill="none"
        stroke="var(--link)"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeDasharray="28 22 28 22"
        className="dag-node-running-orbit"
      />
    </svg>
  );
}

function resolvePodSurfaceClass(
  isHub: boolean,
  isWorking: boolean,
  isSelected: boolean,
  isFocus: boolean,
): string {
  if (isWorking) {
    return 'border border-transparent bg-[var(--card)] shadow-sm';
  }
  if (isSelected) {
    return 'border border-[var(--foreground)] ring-1 ring-[var(--foreground)]/20 bg-[var(--card)] shadow-sm';
  }
  if (isFocus) {
    return 'border border-[var(--link)] bg-[var(--card)] shadow-xs';
  }
  if (isHub) {
    return 'border border-[color-mix(in_srgb,var(--link)_34%,var(--border))] bg-[var(--card)] shadow-xs hover:border-[var(--link)]';
  }
  return 'border border-[var(--border)] bg-[var(--card)] shadow-2xs hover:border-[var(--muted-foreground)]';
}

export function SwarmAgentPodCard({
  node,
  isSelected,
  subagentEnabled,
  onSelect,
}: {
  readonly node: SwarmTopologyNode;
  readonly isSelected: boolean;
  readonly subagentEnabled: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const styles = resolveStateStyles(node.stateLabel);
  const surfaceClass = resolvePodSurfaceClass(node.isHub, node.isWorking, isSelected, node.isFocus);
  const providerTint = resolveProviderDotColor(node.modelLabel);
  const roleChipClass = resolveRoleChipClass(node.roleKind);

  return (
    <div
      style={{
        left: `${String(node.x)}px`,
        top: `${String(node.y)}px`,
        width: `${String(node.width)}px`,
        height: `${String(node.height)}px`,
      }}
      className="absolute z-10"
    >
      <button
        type="button"
        data-testid={`swarm-topology-node-${node.id}`}
        data-node-state={node.stateLabel}
        data-node-hub={node.isHub ? 'true' : 'false'}
        aria-pressed={isSelected}
        onClick={onSelect}
        className={`group relative flex h-full w-full cursor-pointer flex-col justify-between px-3 py-2.5 text-left transition-[border-color,box-shadow,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)] ${
          node.isHub ? 'rounded-2xl' : 'rounded-xl'
        } ${surfaceClass}`}
      >
        {node.isWorking ? <RunningPodOutline nodeId={node.id} isHub={node.isHub} /> : null}

        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="relative inline-flex size-2 shrink-0 items-center justify-center">
              {node.isWorking ? (
                <span
                  aria-hidden="true"
                  className="dag-running-dot-ring absolute inset-0 rounded-full bg-[var(--link)]"
                />
              ) : null}
              <span
                className={`relative size-2 rounded-full ${styles.dotClass}`}
                aria-hidden="true"
              />
            </span>
            <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
              @{node.id}
            </span>
          </span>

          <span
            className={`inline-flex shrink-0 items-center rounded-lg px-1.5 py-0.5 text-[11px] font-semibold ${styles.badgeClass}`}
          >
            {t(swarmStateLabelKey(node.stateLabel))}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-medium ${roleChipClass}`}
          >
            <MemberRoleIcon roleKind={node.roleKind} />
            <span>{node.roleBadgeLabel}</span>
          </span>
          {node.isHub ? (
            <span
              data-testid="swarm-hub-shared-board-badge"
              className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]"
            >
              {t('swarm.topology.sharedBoardBadge')}
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--card-border)] pt-1 font-mono text-[11px] text-[var(--muted-foreground)]">
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <span
              aria-hidden="true"
              style={{ backgroundColor: providerTint }}
              className="size-1.5 shrink-0 rounded-full"
            />
            <span className="truncate">{node.modelLabel}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
            {subagentEnabled ? (
              <span className="rounded-lg bg-[var(--link-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--link)]">
                {t('swarm.topology.subagentsOn')}
              </span>
            ) : null}
            <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('swarm.common.turns', { turns: node.turnsUsed })}
            </span>
          </span>
        </div>
      </button>
    </div>
  );
}

export function SwarmTopologyEdgeLayer({
  totalWidth,
  totalHeight,
  hubCenter,
  orbitRing,
  edges,
  markerPrefix,
}: {
  readonly totalWidth: number;
  readonly totalHeight: number;
  readonly hubCenter: SwarmTopologyPoint;
  readonly orbitRing: SwarmOrbitRing | null;
  readonly edges: readonly SwarmTopologyEdge[];
  readonly markerPrefix: string;
}): ReactElement {
  const { t } = useTranslation();
  const defaultMarkerId = `${markerPrefix}-arrow-default`;
  const activeMarkerId = `${markerPrefix}-arrow-active`;
  const peerMarkerId = `${markerPrefix}-arrow-peer`;

  return (
    <svg
      data-testid="swarm-topology-svg"
      viewBox={`0 0 ${String(totalWidth)} ${String(totalHeight)}`}
      style={{
        width: `${String(totalWidth)}px`,
        height: `${String(totalHeight)}px`,
      }}
      className="pointer-events-none absolute inset-0 block overflow-visible"
      role="img"
      aria-label={t('swarm.topology.graphAria')}
    >
      <defs>
        <marker
          id={defaultMarkerId}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto"
        >
          <path
            d="M1.2 1.4 6.8 4 1.2 6.6Z"
            fill="color-mix(in srgb, var(--foreground) 42%, var(--border))"
          />
        </marker>
        <marker
          id={peerMarkerId}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto"
        >
          <path
            d="M1.2 1.4 6.8 4 1.2 6.6Z"
            fill="color-mix(in srgb, var(--warning) 62%, var(--foreground))"
          />
        </marker>
        <marker
          id={activeMarkerId}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M1.2 1.4 6.8 4 1.2 6.6Z" fill="var(--link)" />
        </marker>
      </defs>

      {orbitRing !== null ? (
        <g data-testid="swarm-orbit-guide" aria-hidden="true">
          <ellipse
            cx={orbitRing.cx}
            cy={orbitRing.cy}
            rx={orbitRing.rx}
            ry={orbitRing.ry}
            fill="none"
            stroke="color-mix(in srgb, var(--foreground) 12%, var(--border))"
            strokeWidth={1.15}
            strokeDasharray="4 6"
          />
          <circle
            cx={hubCenter.x}
            cy={hubCenter.y}
            r={74}
            fill="none"
            stroke="color-mix(in srgb, var(--link) 14%, transparent)"
            strokeWidth={1}
          />
        </g>
      ) : null}

      {edges.map((edge) => {
        const isPeerChord = edge.routeKind === 'peer_to_peer';
        if (edge.activeNow) {
          return (
            <g
              key={edge.key}
              data-testid={`swarm-topology-edge-${edge.from}-${edge.to}`}
              data-route-kind={edge.routeKind}
            >
              <path
                d={edge.pathD}
                fill="none"
                stroke="color-mix(in srgb, var(--link) 28%, var(--border))"
                strokeWidth={2.2}
                strokeDasharray={edge.viaAll ? '5 4' : undefined}
                markerEnd={`url(#${activeMarkerId})`}
              />
              <path
                d={edge.pathD}
                pathLength={100}
                fill="none"
                stroke="var(--link)"
                strokeWidth={2.3}
                strokeLinecap="round"
                strokeDasharray="24 76"
                className="dag-ribbon-running-flow"
              />
            </g>
          );
        }
        return (
          <path
            key={edge.key}
            data-testid={`swarm-topology-edge-${edge.from}-${edge.to}`}
            data-route-kind={edge.routeKind}
            d={edge.pathD}
            fill="none"
            stroke={
              isPeerChord
                ? 'color-mix(in srgb, var(--warning) 48%, var(--border))'
                : 'color-mix(in srgb, var(--foreground) 32%, var(--border))'
            }
            strokeWidth={isPeerChord ? 1.65 : 1.55}
            strokeDasharray={edge.viaAll ? '5 4' : isPeerChord ? '6 3' : undefined}
            markerEnd={`url(#${isPeerChord ? peerMarkerId : defaultMarkerId})`}
            opacity={0.88}
          />
        );
      })}
    </svg>
  );
}

export function SwarmTopologyBadgeLayer({
  badges,
  onSelectSeq,
}: {
  readonly badges: readonly SwarmTopologyBadge[];
  readonly onSelectSeq?: ((seq: number) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {badges.map((badge) => (
        <button
          key={badge.edgeKey}
          type="button"
          data-testid={`swarm-topology-badge-${badge.from}-${badge.to}`}
          title={t('swarm.topology.badgeTitle', { from: badge.from, to: badge.to, posts: badge.count, seq: badge.latestSeq })}
          onClick={() => {
            onSelectSeq?.(badge.latestSeq);
          }}
          style={{
            left: `${String(badge.x)}px`,
            top: `${String(badge.y)}px`,
            minWidth: `${String(badge.width)}px`,
            height: `${String(badge.height)}px`,
            transform: 'translate(-50%, -50%)',
          }}
          className={`pointer-events-auto absolute inline-flex cursor-pointer items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-semibold tabular-nums shadow-2xs transition-colors duration-150 ${
            badge.activeNow
              ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
              : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--foreground)]'
          }`}
        >
          {badge.label}
        </button>
      ))}
    </div>
  );
}
