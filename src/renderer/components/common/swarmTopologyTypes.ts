import type {
  SwarmBoardMessageView,
  SwarmMemberView,
} from '../types/uiModels';
import type { SwarmDisplayState } from './swarmStateLabels';

export type SwarmNodeRoleGroup = 'COORDINATOR' | 'WORKER' | 'HELPER' | 'VERIFIER' | 'MONITOR';

export interface SwarmTopologyPoint {
  readonly x: number;
  readonly y: number;
}

export interface SwarmTopologyRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SwarmOrbitRing {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export interface SwarmTopologyNode {
  readonly id: string;
  readonly isHub: boolean;
  readonly orbitAngleRad: number | null;
  readonly x: number;
  readonly y: number;
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
  readonly roleKind: SwarmMemberView['roleKind'];
  readonly roleBadgeLabel: string;
  readonly stateLabel: SwarmDisplayState;
  readonly isWorking: boolean;
  readonly isActiveParticipant: boolean;
  readonly isFocus: boolean;
  readonly modelLabel: string;
  readonly turnsUsed: number;
  readonly workspaceMode: SwarmMemberView['workspaceMode'] | null;
  readonly member: SwarmMemberView | null;
}

export type SwarmEdgeRouteKind = 'hub_to_peer' | 'peer_to_hub' | 'peer_to_peer';

export interface SwarmCubicSegment {
  readonly kind: 'cubic';
  readonly p0: SwarmTopologyPoint;
  readonly p1: SwarmTopologyPoint;
  readonly p2: SwarmTopologyPoint;
  readonly p3: SwarmTopologyPoint;
}

export interface SwarmLineSegment {
  readonly kind: 'line';
  readonly from: SwarmTopologyPoint;
  readonly to: SwarmTopologyPoint;
}

export type SwarmEdgeSegment = SwarmCubicSegment | SwarmLineSegment;

export interface SwarmTopologyBadge {
  readonly edgeKey: string;
  readonly from: string;
  readonly to: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly count: number;
  readonly latestSeq: number;
  readonly activeNow: boolean;
  readonly viaAll: boolean;
}

export interface SwarmTopologyEdge {
  readonly key: string;
  readonly from: string;
  readonly to: string;
  readonly routeKind: SwarmEdgeRouteKind;
  readonly pathD: string;
  readonly segments: readonly SwarmEdgeSegment[];
  readonly count: number;
  readonly latestSeq: number;
  readonly activeSeq: number | null;
  readonly viaAll: boolean;
  readonly activeNow: boolean;
  readonly badge: SwarmTopologyBadge;
}

export interface AggregatedTopologyEdge {
  readonly key: string;
  readonly from: string;
  readonly to: string;
  count: number;
  latestSeq: number;
  activeSeq: number | null;
  viaAll: boolean;
  activeNow: boolean;
}

export interface SwarmTopologyLayout {
  readonly totalWidth: number;
  readonly totalHeight: number;
  readonly hubCenter: SwarmTopologyPoint;
  readonly orbitRing: SwarmOrbitRing | null;
  readonly nodes: readonly SwarmTopologyNode[];
  readonly edges: readonly SwarmTopologyEdge[];
  readonly badges: readonly SwarmTopologyBadge[];
  readonly activeParticipants: ReadonlySet<string>;
}

export interface ComputeSwarmTopologyParams {
  readonly members: readonly SwarmMemberView[];
  readonly allMessages: readonly SwarmBoardMessageView[];
  readonly visibleMessages: readonly SwarmBoardMessageView[];
  readonly activePost: SwarmBoardMessageView | undefined;
  readonly expandAll: boolean;
  readonly hideInactive: boolean;
  readonly isRunCompleted?: boolean | undefined;
}
