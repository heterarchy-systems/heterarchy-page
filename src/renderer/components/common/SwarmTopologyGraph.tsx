import {
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ComposerAgentSlotSpec } from '../../api/types';
import {
  normalizeSwarmRunViewForDisplay,
} from '../../api/swarmLiveSyncHelpers';
import { isSwarmRunCompletedState } from '../../api/swarmLifecycleAuthority';
import type { SwarmMemberView, SwarmRunView } from '../types/uiModels';
import {
  SwarmTopologyInspectorStrip,
  SwarmTopologyToolbar,
} from './SwarmTopologyControls';
import {
  computeSwarmTopologyLayout,
  type SwarmTopologyLayout,
  type SwarmTopologyNode,
} from './swarmTopologyLayout';
import {
  SwarmAgentPodCard,
  SwarmTopologyBadgeLayer,
  SwarmTopologyEdgeLayer,
} from './SwarmTopologyParts';

const MIN_ZOOM_PERCENT = 55;
const MAX_ZOOM_PERCENT = 175;
const ZOOM_STEP_PERCENT = 15;
const COMPACT_STUDIO_HEIGHT_PX = 360;
const MIN_STUDIO_HEIGHT_PX = 240;
const MAX_STUDIO_HEIGHT_PX = 720;

export interface SwarmTopologyGraphProps {
  readonly swarm: SwarmRunView;
  readonly mode: 'studio' | 'compact';
  readonly selectedMemberId?: string | null | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onSelectMember: (member: SwarmMemberView) => void;
  readonly onOpenMemberStream?: ((member: SwarmMemberView) => void) | undefined;
}

function isSubagentEnabledForMember(
  member: SwarmMemberView | null,
  slots: readonly ComposerAgentSlotSpec[] | undefined,
): boolean {
  if (member === null || slots === undefined || slots.length === 0) {
    return false;
  }
  const exact = slots.find(
    (s) => s.rosterName.trim().toLowerCase() === member.rosterName.toLowerCase(),
  );
  if (exact !== undefined) {
    return exact.allowSubagents === true;
  }
  return member.roleKind === 'COORDINATOR'
    ? slots.some((s) => s.role === 'COORDINATOR' && s.allowSubagents === true)
    : false;
}

function clampHeight(px: number): number {
  return Math.max(MIN_STUDIO_HEIGHT_PX, Math.min(MAX_STUDIO_HEIGHT_PX, Math.round(px)));
}

function clampZoom(pct: number): number {
  return Math.max(MIN_ZOOM_PERCENT, Math.min(MAX_ZOOM_PERCENT, pct));
}

function resolveClampedReplayStep(replayStep: number, postCount: number): number {
  if (postCount === 0) {
    return 0;
  }
  return replayStep === 0 || replayStep > postCount ? postCount : replayStep;
}

function resolveSelectedTopologyMember(
  swarm: SwarmRunView,
  effectiveSelectedId: string | null,
  activeAuthorName: string | undefined,
): SwarmMemberView | null {
  return (
    swarm.members.find((m) => m.memberId === effectiveSelectedId) ??
    (activeAuthorName !== undefined
      ? swarm.members.find((m) => m.rosterName === activeAuthorName)
      : undefined) ??
    swarm.members.at(0) ??
    null
  );
}

function resolveResizeKeyDelta(key: string): number {
  if (key === 'ArrowDown') {
    return 32;
  }
  return key === 'ArrowUp' ? -32 : 0;
}

function isInsideButtonTarget(target: EventTarget): boolean {
  return target instanceof Element && target.closest('button') !== null;
}

function SwarmTopologyViewportStage({
  mode,
  layout,
  zoomPercent,
  panOffset,
  isDragging,
  canvasHeightPx,
  isResizing,
  selectedMemberId,
  agentSlots,
  markerPrefix,
  onWheel,
  onMouseDown,
  onMouseMove,
  onMouseEnd,
  onSelectNode,
  onSelectBadgeSeq,
  onStartResize,
  onResizeKeyDown,
  onResetHeight,
}: {
  readonly mode: 'studio' | 'compact';
  readonly layout: SwarmTopologyLayout;
  readonly zoomPercent: number;
  readonly panOffset: { readonly x: number; readonly y: number };
  readonly isDragging: boolean;
  readonly canvasHeightPx: number;
  readonly isResizing: boolean;
  readonly selectedMemberId: string | null;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly markerPrefix: string;
  readonly onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void;
  readonly onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => void;
  readonly onMouseMove: (event: ReactMouseEvent<HTMLDivElement>) => void;
  readonly onMouseEnd: () => void;
  readonly onSelectNode: (node: SwarmTopologyNode) => void;
  readonly onSelectBadgeSeq: (seq: number) => void;
  readonly onStartResize: (clientY: number) => void;
  readonly onResizeKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  readonly onResetHeight: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const zoomScale = zoomPercent / 100;
  const scaledWidth = Math.round(layout.totalWidth * zoomScale);
  const scaledHeight = Math.round(layout.totalHeight * zoomScale);

  return (
    <div className="space-y-1">
      <div
        data-testid="swarm-topology-viewport"
        style={mode === 'studio' ? { height: `${String(canvasHeightPx)}px` } : undefined}
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseEnd}
        onMouseLeave={onMouseEnd}
        className="dag-blueprint-viewport overflow-auto rounded-2xl border border-[var(--card-border)] codex-scroll cursor-grab active:cursor-grabbing"
      >
        <div className="flex min-h-full min-w-full p-4">
          <div
            style={{
              width: `${String(scaledWidth)}px`,
              minHeight: `${String(scaledHeight)}px`,
            }}
            className="m-auto shrink-0"
          >
            <div
              data-testid="swarm-topology-stage"
              data-zoom-percent={String(zoomPercent)}
              style={{
                width: `${String(layout.totalWidth)}px`,
                height: `${String(layout.totalHeight)}px`,
                transform: `translate(${String(panOffset.x)}px, ${String(panOffset.y)}px) scale(${String(zoomScale)})`,
                transformOrigin: 'top left',
                transition: isDragging ? 'none' : 'transform 120ms ease-out',
              }}
              className="relative select-none"
            >
              <SwarmTopologyEdgeLayer
                totalWidth={layout.totalWidth}
                totalHeight={layout.totalHeight}
                hubCenter={layout.hubCenter}
                orbitRing={layout.orbitRing}
                edges={layout.edges}
                markerPrefix={markerPrefix}
              />
              {layout.nodes.map((node) => (
                <SwarmAgentPodCard
                  key={node.id}
                  node={node}
                  isSelected={selectedMemberId !== null && node.member?.memberId === selectedMemberId}
                  subagentEnabled={isSubagentEnabledForMember(node.member, agentSlots)}
                  onSelect={() => {
                    onSelectNode(node);
                  }}
                />
              ))}
              <SwarmTopologyBadgeLayer
                badges={layout.badges}
                onSelectSeq={onSelectBadgeSeq}
              />
            </div>
          </div>
        </div>
      </div>

      {mode === 'studio' ? (
        <div
          data-testid="swarm-topology-resize-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('swarm.topology.resizeAria')}
          aria-valuenow={canvasHeightPx}
          aria-valuemin={MIN_STUDIO_HEIGHT_PX}
          aria-valuemax={MAX_STUDIO_HEIGHT_PX}
          tabIndex={0}
          title={t('swarm.topology.resizeTitle')}
          onMouseDown={(event) => {
            event.preventDefault();
            onStartResize(event.clientY);
          }}
          onKeyDown={onResizeKeyDown}
          onDoubleClick={onResetHeight}
          className="group flex h-4 w-full cursor-ns-resize items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--link)]"
        >
          <span
            className={`h-1 w-10 rounded-full transition-colors duration-150 ${
              isResizing
                ? 'bg-[var(--foreground)]'
                : 'bg-[var(--border)] group-hover:bg-[var(--muted-foreground)]'
            }`}
          />
        </div>
      ) : null}
    </div>
  );
}

export function SwarmTopologyGraph({
  swarm,
  mode,
  selectedMemberId = null,
  agentSlots,
  onSelectMember,
  onOpenMemberStream,
}: SwarmTopologyGraphProps): ReactElement {
  const { t } = useTranslation();
  const markerPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [replayStep, setReplayStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hideInactive, setHideInactive] = useState(false);
  const [expandAll, setExpandAll] = useState(true);
  const [zoomPercent, setZoomPercent] = useState<number>(mode === 'compact' ? 85 : 100);
  const [panOffset, setPanOffset] = useState<{ readonly x: number; readonly y: number }>({ x: 0, y: 0 });
  const [dragStart, setDragStart] = useState<{
    readonly mouseX: number;
    readonly mouseY: number;
    readonly baseX: number;
    readonly baseY: number;
  } | null>(null);
  const [canvasHeightPx, setCanvasHeightPx] = useState<number>(MAX_STUDIO_HEIGHT_PX);
  const [resizeDrag, setResizeDrag] = useState<{
    readonly startY: number;
    readonly startHeight: number;
  } | null>(null);
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(null);

  const postCount = swarm.messages.length;
  const clampedReplayStep = resolveClampedReplayStep(replayStep, postCount);
  const isActivelyPlaying = isPlaying && postCount > 0 && clampedReplayStep < postCount;

  useEffect(() => {
    if (!isActivelyPlaying) {
      return undefined;
    }
    const timerId = window.setInterval(() => {
      setReplayStep((prev) => Math.min(postCount, prev + 1));
    }, 650);
    return () => {
      window.clearInterval(timerId);
    };
  }, [isActivelyPlaying, postCount]);

  useEffect(() => {
    if (resizeDrag === null) {
      return undefined;
    }
    const onMove = (event: MouseEvent): void => {
      setCanvasHeightPx(clampHeight(resizeDrag.startHeight + (event.clientY - resizeDrag.startY)));
    };
    const onUp = (): void => {
      setResizeDrag(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizeDrag]);

  const displaySwarm = useMemo(() => normalizeSwarmRunViewForDisplay(swarm), [swarm]);
  const isRunCompleted = isSwarmRunCompletedState(displaySwarm.state);
  const activePost = displaySwarm.messages.at(Math.max(0, clampedReplayStep - 1));
  const visibleMessages = useMemo(
    () => displaySwarm.messages.slice(0, clampedReplayStep),
    [displaySwarm.messages, clampedReplayStep],
  );
  const layout = useMemo(
    () =>
      computeSwarmTopologyLayout({
        members: displaySwarm.members,
        allMessages: displaySwarm.messages,
        visibleMessages,
        activePost,
        expandAll,
        hideInactive,
        isRunCompleted,
      }),
    [
      displaySwarm.members,
      displaySwarm.messages,
      visibleMessages,
      activePost,
      expandAll,
      hideInactive,
      isRunCompleted,
    ],
  );

  const selectedMember = resolveSelectedTopologyMember(
    displaySwarm,
    localSelectedId ?? selectedMemberId,
    activePost?.authorRosterName,
  );

  if (postCount === 0) {
    return (
      <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-8 text-center text-xs text-[var(--muted-foreground)]">
        {t(mode === 'studio' ? 'swarm.topology.emptyStudio' : 'swarm.topology.emptyCompact')}
      </div>
    );
  }

  const isTallCanvas = canvasHeightPx >= MAX_STUDIO_HEIGHT_PX - 20;

  const handleTogglePlay = (): void => {
    if (isActivelyPlaying) {
      setIsPlaying(false);
      return;
    }
    if (clampedReplayStep >= postCount) {
      setReplayStep(1);
    }
    setIsPlaying(true);
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    setZoomPercent((prev) =>
      clampZoom(prev + (event.deltaY < 0 ? ZOOM_STEP_PERCENT : -ZOOM_STEP_PERCENT)),
    );
  };

  const handleMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (isInsideButtonTarget(event.target)) {
      return;
    }
    setDragStart({
      mouseX: event.clientX,
      mouseY: event.clientY,
      baseX: panOffset.x,
      baseY: panOffset.y,
    });
  };

  const handleMouseMove = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (dragStart !== null) {
      setPanOffset({
        x: dragStart.baseX + (event.clientX - dragStart.mouseX),
        y: dragStart.baseY + (event.clientY - dragStart.mouseY),
      });
    }
  };

  const handleSelectNode = (node: SwarmTopologyNode): void => {
    if (node.member !== null) {
      setLocalSelectedId(node.member.memberId);
      onSelectMember(node.member);
    }
  };

  const handleSelectBadgeSeq = (seq: number): void => {
    const idx = swarm.messages.findIndex((msg) => msg.sequence === seq);
    if (idx >= 0) {
      setIsPlaying(false);
      setReplayStep(idx + 1);
    }
  };

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const delta = resolveResizeKeyDelta(event.key);
    if (delta !== 0) {
      event.preventDefault();
      setCanvasHeightPx((prev) => clampHeight(prev + delta));
    }
  };

  return (
    <div className="space-y-3" data-testid="swarm-topology-graph">
      <SwarmTopologyToolbar
        mode={mode}
        postCount={postCount}
        clampedReplayStep={clampedReplayStep}
        isActivelyPlaying={isActivelyPlaying}
        activePost={activePost}
        hideInactive={hideInactive}
        expandAll={expandAll}
        zoomPercent={zoomPercent}
        isTallCanvas={isTallCanvas}
        isRunCompleted={isRunCompleted}
        onStepStart={() => {
          setIsPlaying(false);
          setReplayStep(1);
        }}
        onStepPrev={() => {
          setIsPlaying(false);
          setReplayStep(Math.max(1, clampedReplayStep - 1));
        }}
        onStepNext={() => {
          setIsPlaying(false);
          setReplayStep(Math.min(postCount, clampedReplayStep + 1));
        }}
        onTogglePlay={handleTogglePlay}
        onScrub={(step) => {
          setIsPlaying(false);
          setReplayStep(step);
        }}
        onJumpLive={() => {
          setIsPlaying(false);
          setReplayStep(postCount);
        }}
        onToggleHideInactive={setHideInactive}
        onToggleExpandAll={setExpandAll}
        onZoomOut={() => {
          setZoomPercent((prev) => clampZoom(prev - ZOOM_STEP_PERCENT));
        }}
        onZoomReset={() => {
          setZoomPercent(100);
          setPanOffset({ x: 0, y: 0 });
        }}
        onZoomIn={() => {
          setZoomPercent((prev) => clampZoom(prev + ZOOM_STEP_PERCENT));
        }}
        onToggleTallCanvas={
          mode === 'studio'
            ? () => {
                setCanvasHeightPx(isTallCanvas ? COMPACT_STUDIO_HEIGHT_PX : MAX_STUDIO_HEIGHT_PX);
              }
            : undefined
        }
      />

      <SwarmTopologyViewportStage
        mode={mode}
        layout={layout}
        zoomPercent={zoomPercent}
        panOffset={panOffset}
        isDragging={dragStart !== null}
        canvasHeightPx={canvasHeightPx}
        isResizing={resizeDrag !== null}
        selectedMemberId={selectedMember?.memberId ?? null}
        agentSlots={agentSlots}
        markerPrefix={markerPrefix}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseEnd={() => {
          setDragStart(null);
        }}
        onSelectNode={handleSelectNode}
        onSelectBadgeSeq={handleSelectBadgeSeq}
        onStartResize={(clientY) => {
          setResizeDrag({ startY: clientY, startHeight: canvasHeightPx });
        }}
        onResizeKeyDown={handleResizeKeyDown}
        onResetHeight={() => {
          setCanvasHeightPx(MAX_STUDIO_HEIGHT_PX);
        }}
      />

      <SwarmTopologyInspectorStrip
        activePost={activePost}
        selectedMember={selectedMember}
        isRunCompleted={isRunCompleted}
        onOpenMemberStream={onOpenMemberStream ?? onSelectMember}
      />
    </div>
  );
}
