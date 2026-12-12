import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ComposerSlotRole } from '../../api/types';
import type { DagNodeView } from '../types/uiModels';
import {
  DagStudioStageGraph,
  type DagNodeVerdictView,
} from './DagStudioStageGraph';
import {
  STAGE_COL_WIDTH_PX,
  STAGE_CONNECTOR_WIDTH_PX,
  type DagEdgeInput,
} from './dagStageGraphLayout';

interface DagStudioPipelineCanvasProps {
  readonly layers: readonly (readonly DagNodeView[])[];
  readonly edges: readonly DagEdgeInput[];
  readonly selectedNodeId: string | null;
  readonly isPaused: boolean;
  readonly isRunAborted: boolean;
  readonly isLiveActive: boolean;
  readonly isDispatchingWave?: boolean | undefined;
  readonly mutationsLocked: boolean;
  readonly resolveVerdict: (node: DagNodeView) => DagNodeVerdictView;
  readonly extractModelSubtitle: (node: DagNodeView) => string | null;
  readonly resolveSubagentState?:
    | ((
        node: DagNodeView,
        stageIdx: number,
        stageCount: number,
      ) => { readonly allowSubagents: boolean; readonly role: ComposerSlotRole })
    | undefined;
  readonly onToggleNodeSubagents?: ((nodeId: string) => void) | undefined;
  readonly subagentToggleDisabled?: boolean | undefined;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage?:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
}

const MIN_ZOOM_PERCENT = 50;
const MAX_ZOOM_PERCENT = 175;
const ZOOM_STEP_PERCENT = 15;
const MIN_CANVAS_HEIGHT_PX = 180;
const DEFAULT_CANVAS_HEIGHT_PX = 276;
const EXPANDED_CANVAS_HEIGHT_PX = 440;
const MAX_CANVAS_HEIGHT_PX = 680;
const KEYBOARD_RESIZE_STEP_PX = 28;
const LEGEND_ITEMS = [
  { colorClass: 'bg-[var(--success)]', labelKey: 'dag.studio.legendVerified' },
  { colorClass: 'bg-[var(--link)]', labelKey: 'dag.studio.legendRunning' },
  { colorClass: 'bg-[var(--warning)]', labelKey: 'dag.studio.legendStopped' },
  { colorClass: 'bg-[var(--error)]', labelKey: 'dag.studio.legendFailed' },
] as const;

function clampCanvasHeight(value: number): number {
  return Math.max(MIN_CANVAS_HEIGHT_PX, Math.min(MAX_CANVAS_HEIGHT_PX, Math.round(value)));
}

function VerticalExpandIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className="size-3 shrink-0"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.5v11" />
      <path d="M5.5 5 8 2.5 10.5 5" />
      <path d="M5.5 11 8 13.5 10.5 11" />
    </svg>
  );
}

export function DagStudioPipelineCanvas({
  layers,
  edges,
  selectedNodeId,
  isPaused,
  isRunAborted,
  isLiveActive,
  isDispatchingWave,
  mutationsLocked,
  resolveVerdict,
  extractModelSubtitle,
  resolveSubagentState,
  onToggleNodeSubagents,
  subagentToggleDisabled = false,
  onSelectNode,
  onRetryFromStage,
}: DagStudioPipelineCanvasProps): ReactElement {
  const { t } = useTranslation();
  const [zoomPercent, setZoomPercent] = useState(100);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [dragStart, setDragStart] = useState<{
    readonly clientX: number;
    readonly clientY: number;
    readonly originX: number;
    readonly originY: number;
  } | null>(null);
  const [canvasHeightPx, setCanvasHeightPx] = useState(DEFAULT_CANVAS_HEIGHT_PX);
  const [resizeDrag, setResizeDrag] = useState<{
    readonly startY: number;
    readonly startHeight: number;
  } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [naturalStageHeight, setNaturalStageHeight] = useState(156);

  useEffect(() => {
    if (resizeDrag === null) {
      return undefined;
    }
    const handleMouseMove = (event: MouseEvent): void => {
      setCanvasHeightPx(clampCanvasHeight(resizeDrag.startHeight + event.clientY - resizeDrag.startY));
    };
    const handleMouseUp = (): void => {
      setResizeDrag(null);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizeDrag]);

  useEffect(() => {
    const element = stageRef.current;
    if (element === null) {
      return undefined;
    }
    const measure = (): void => {
      if (element.offsetHeight > 0) {
        setNaturalStageHeight(element.offsetHeight);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [layers]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const selected = stageRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"][data-node-status]');
    if (!viewport || !selected || selectedNodeId === null) return;
    const bounds = viewport.getBoundingClientRect();
    const rect = selected.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) {
      viewport.scrollLeft += (rect.left + rect.right - bounds.left - bounds.right) / 2;
    }
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      viewport.scrollTop += (rect.top + rect.bottom - bounds.top - bounds.bottom) / 2;
    }
  }, [selectedNodeId, zoomPercent]);

  const zoomScale = zoomPercent / 100;
  const stageCount = Math.max(1, layers.length);
  const ribbonSvgWidth =
    stageCount * STAGE_COL_WIDTH_PX + Math.max(0, stageCount - 1) * STAGE_CONNECTOR_WIDTH_PX;
  const scaledStageWidth = Math.round(ribbonSvgWidth * zoomScale);
  const scaledStageMinHeight = Math.round(naturalStageHeight * zoomScale);
  const isCanvasExpanded = canvasHeightPx >= 340;

  const handleZoomOut = (): void => {
    setZoomPercent((previous) => Math.max(MIN_ZOOM_PERCENT, previous - ZOOM_STEP_PERCENT));
  };
  const handleZoomIn = (): void => {
    setZoomPercent((previous) => Math.min(MAX_ZOOM_PERCENT, previous + ZOOM_STEP_PERCENT));
  };
  const handleZoomReset = (): void => {
    setZoomPercent(100);
    setPanOffset({ x: 0, y: 0 });
  };
  const handleCanvasWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    if (event.deltaY < 0) {
      handleZoomIn();
    } else if (event.deltaY > 0) {
      handleZoomOut();
    }
  };
  const handleCanvasMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('button') !== null) {
      return;
    }
    setDragStart({
      clientX: event.clientX,
      clientY: event.clientY,
      originX: panOffset.x,
      originY: panOffset.y,
    });
  };
  const handleCanvasMouseMove = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (dragStart === null) {
      return;
    }
    setPanOffset({
      x: dragStart.originX + event.clientX - dragStart.clientX,
      y: dragStart.originY + event.clientY - dragStart.clientY,
    });
  };
  const handleCanvasMouseUp = (): void => {
    setDragStart(null);
  };
  const handleResizeHandleMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setResizeDrag({ startY: event.clientY, startHeight: canvasHeightPx });
  };
  const handleResizeHandleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCanvasHeightPx((previous) => clampCanvasHeight(previous + KEYBOARD_RESIZE_STEP_PX));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCanvasHeightPx((previous) => clampCanvasHeight(previous - KEYBOARD_RESIZE_STEP_PX));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setCanvasHeightPx(MIN_CANVAS_HEIGHT_PX);
    } else if (event.key === 'End') {
      event.preventDefault();
      setCanvasHeightPx(MAX_CANVAS_HEIGHT_PX);
    }
  };

  return (
    <div
      data-testid="dag-pipeline-canvas-box"
      className="min-w-0 space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--sidebar)]/55 px-4 pt-3 pb-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/65 px-1 pb-2.5">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
          <span className="font-semibold text-[var(--foreground)]">
            {t('dag.studio.pipelineSummary', {
              stages: layers.length,
              edges: edges.length,
            })}
          </span>
          {LEGEND_ITEMS.map(({ colorClass, labelKey }) => (
            <span key={labelKey} className="inline-flex items-center gap-1">
              <span className={`size-2 rounded-full ${colorClass}`} aria-hidden="true" />
              <span>{t(labelKey === 'dag.studio.legendVerified' && layers[0]?.[0]?.evidenceCount === null
                ? 'dag.verdict.turnDone' : labelKey)}</span>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="dag-canvas-expand-toggle"
            aria-pressed={isCanvasExpanded}
            onClick={() => {
              setCanvasHeightPx((previous) =>
                previous >= 340 ? DEFAULT_CANVAS_HEIGHT_PX : EXPANDED_CANVAS_HEIGHT_PX,
              );
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--background)]/80 px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <VerticalExpandIcon />
            <span>{t(isCanvasExpanded ? 'dag.studio.canvasDefaultHeight' : 'dag.studio.canvasExpand')}</span>
          </button>
          <div
            data-testid="dag-zoom-controls"
            className="inline-flex items-center gap-0.5 rounded-full bg-[var(--background)]/80 px-1 py-0.5 font-mono text-[11px]"
          >
            <button
              type="button"
              data-testid="dag-zoom-out-button"
              aria-label={t('dag.studio.zoomOutAria')}
              disabled={zoomPercent <= MIN_ZOOM_PERCENT}
              onClick={handleZoomOut}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35"
            >
              −
            </button>
            <button
              type="button"
              data-testid="dag-zoom-reset-button"
              aria-label={t('dag.studio.zoomResetAria')}
              onClick={handleZoomReset}
              className="cursor-pointer rounded-full px-2 py-0.5 font-semibold text-[var(--foreground)] hover:bg-[var(--secondary)] tabular-nums"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              data-testid="dag-zoom-in-button"
              aria-label={t('dag.studio.zoomInAria')}
              disabled={zoomPercent >= MAX_ZOOM_PERCENT}
              onClick={handleZoomIn}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35"
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div
        ref={viewportRef}
        data-testid="dag-zoom-viewport"
        data-canvas-height={String(canvasHeightPx)}
        style={{ height: `${String(canvasHeightPx)}px` }}
        onWheel={handleCanvasWheel}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        className="dag-blueprint-viewport overflow-auto rounded-xl codex-scroll cursor-grab active:cursor-grabbing"
      >
        <div data-testid="dag-zoom-center-track" className="flex min-h-full min-w-full px-3 py-3">
          <div
            data-testid="dag-zoom-stage-sizer"
            style={{ width: `${String(scaledStageWidth)}px`, minHeight: `${String(scaledStageMinHeight)}px` }}
            className="m-auto shrink-0"
          >
            <div
              ref={stageRef}
              data-testid="dag-canvas-stage"
              data-zoom-percent={String(zoomPercent)}
              data-node-scale={zoomScale.toFixed(2)}
              style={{
                width: `${String(ribbonSvgWidth)}px`,
                transform: `translate(${String(panOffset.x)}px, ${String(panOffset.y)}px) scale(${String(zoomScale)})`,
                transformOrigin: 'top left',
                transition: dragStart === null ? 'transform 120ms ease-out' : 'none',
              }}
            >
              <DagStudioStageGraph
                layers={layers}
                edges={edges}
                selectedNodeId={selectedNodeId}
                zoomPercent={zoomPercent}
                isPaused={isPaused}
                isRunAborted={isRunAborted}
                isLiveActive={isLiveActive}
                mutationsLocked={mutationsLocked}
                isDispatchingWave={isDispatchingWave}
                resolveVerdict={resolveVerdict}
                extractModelSubtitle={extractModelSubtitle}
                resolveSubagentState={resolveSubagentState}
                onToggleNodeSubagents={onToggleNodeSubagents}
                subagentToggleDisabled={subagentToggleDisabled}
                onSelectNode={onSelectNode}
                onRetryFromStage={onRetryFromStage}
              />
            </div>
          </div>
        </div>
      </div>
      <div
        data-testid="dag-canvas-resize-handle"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('dag.studio.resizeAria')}
        aria-valuenow={canvasHeightPx}
        aria-valuemin={MIN_CANVAS_HEIGHT_PX}
        aria-valuemax={MAX_CANVAS_HEIGHT_PX}
        tabIndex={0}
        title={t('dag.studio.resizeTitle')}
        onMouseDown={handleResizeHandleMouseDown}
        onKeyDown={handleResizeHandleKeyDown}
        onDoubleClick={() => {
          setCanvasHeightPx(DEFAULT_CANVAS_HEIGHT_PX);
        }}
        className="group flex h-4 w-full cursor-ns-resize items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--link)]"
      >
        <span
          className={`h-1 w-10 rounded-full transition-colors duration-150 ${
            resizeDrag !== null
              ? 'bg-[var(--foreground)]'
              : 'bg-[var(--border)] group-hover:bg-[var(--muted-foreground)]'
          }`}
        />
      </div>
    </div>
  );
}
