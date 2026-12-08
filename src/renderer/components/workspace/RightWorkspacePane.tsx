import {
  memo,
  useEffect,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from 'react';
import { CloseIcon } from '../icons/MonolineIcons';
import { useTranslation } from 'react-i18next';
import { CodeChangesTab } from './CodeChangesTab';
import { PlanDagTab } from './PlanDagTab';
import type {
  CodeDiffFileView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
  TechnicalFooterMeta,
  WorkspaceTabId,
} from '../types/uiModels';

export interface RightWorkspacePaneProps {
  readonly open: boolean;
  readonly activeTab: WorkspaceTabId;
  readonly dagState: DagStateView;
  readonly dagHistory?: readonly DagRunHistoryItem[] | undefined;
  readonly activeDagRunId?: string | null | undefined;
  readonly selectedNodeId: string | null;
  readonly dagRun: DagRunView | null;
  readonly diffFiles: readonly CodeDiffFileView[];
  readonly selectedDiffFilePath: string | null;
  readonly branchLabel: string;
  readonly mutationsLocked: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly footerMeta: TechnicalFooterMeta;
  readonly onClose: () => void;
  readonly onSelectTab: (tab: WorkspaceTabId) => void;
  readonly onSelectDagNode: (nodeId: string) => void;
  readonly onOpenDagRun?: ((dagRunId: string, goalId: string) => void) | undefined;
  readonly onToggleFavoriteDagRun?: ((dagRunId: string) => void) | undefined;
  readonly onRenameDagRun?: ((dagRunId: string, newTitle: string) => void) | undefined;
  readonly onDeleteDagRun?: ((dagRunId: string) => void) | undefined;
  readonly onSelectDiffFile: (filePath: string) => void;
  readonly onConvergeCandidate: () => Promise<void>;
  readonly onForgeSettle: () => Promise<void>;
}

const MIN_PANE_WIDTH = 360;
const DEFAULT_PANE_WIDTH = 420;
const EXPANDED_PANE_WIDTH = 540;
const MAX_PANE_WIDTH = 720;

/** Auto-collapsing, horizontally resizable right multi-tab workspace pane. */
function RightWorkspacePaneImpl({
  open,
  activeTab,
  dagState,
  dagHistory = [],
  activeDagRunId,
  selectedNodeId,
  dagRun,
  diffFiles,
  selectedDiffFilePath,
  branchLabel,
  mutationsLocked,
  isConverging,
  isSettling,
  gateError,
  footerMeta,
  onClose,
  onSelectTab,
  onSelectDagNode,
  onOpenDagRun,
  onToggleFavoriteDagRun,
  onRenameDagRun,
  onDeleteDagRun,
  onSelectDiffFile,
  onConvergeCandidate,
  onForgeSettle,
}: RightWorkspacePaneProps): ReactElement | null {
  const { t } = useTranslation();
  const [paneWidth, setPaneWidth] = useState<number>(DEFAULT_PANE_WIDTH);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  useEffect(() => {
    if (!isDragging) {
      return;
    }
    const handleMouseMove = (event: MouseEvent): void => {
      const nextWidth = Math.min(
        MAX_PANE_WIDTH,
        Math.max(MIN_PANE_WIDTH, window.innerWidth - event.clientX),
      );
      setPaneWidth(nextWidth);
    };
    const handleMouseUp = (): void => {
      setIsDragging(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  if (!open) {
    return null;
  }

  const dagProgressText =
    dagState.kind === 'found'
      ? `${String(dagState.nodes.filter((n) => n.lifecycle === 'completed').length)}/${String(dagState.nodes.length)}`
      : null;

  const isWide = paneWidth >= EXPANDED_PANE_WIDTH - 20;

  const handleResizeMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setIsDragging(true);
  };

  return (
    <aside
      aria-label={t('workspacePane.aria')}
      data-testid="right-workspace-pane"
      style={{ width: `${String(paneWidth)}px` }}
      className="relative shrink-0 bg-[var(--background)] border-l border-[var(--card-border)] flex flex-col justify-between min-h-0 max-w-[46vw]"
    >
      {/* Left-edge interactive drag handle for horizontal resize */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('workspacePane.resize')}
        title={t('workspacePane.resizeHint')}
        onMouseDown={handleResizeMouseDown}
        className="
          absolute left-0 top-0 bottom-0 w-1.5 -translate-x-1/2 z-20
          cursor-col-resize hover:bg-[var(--link)]/35 active:bg-[var(--link)]/60
          transition-colors duration-150
        "
      />

      <div className="flex-1 flex flex-col min-h-0">
        <div className="h-11 px-3 border-b border-[var(--card-border)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 min-w-0 flex-wrap" role="tablist" aria-label={t('workspacePane.tabs')}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'dag'}
              onClick={() => {
                onSelectTab('dag');
              }}
              className={
                activeTab === 'dag'
                  ? 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--foreground)] text-xs font-medium transition-colors duration-150'
                  : 'px-2.5 py-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-medium transition-colors duration-150'
              }
            >
              <span>{t('workspacePane.planDag')}</span>
              {dagProgressText !== null ? (
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] ml-1 tabular-nums">
                  {dagProgressText}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'changes'}
              onClick={() => {
                onSelectTab('changes');
              }}
              className={
                activeTab === 'changes'
                  ? 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--foreground)] text-xs font-medium transition-colors duration-150'
                  : 'px-2.5 py-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-medium transition-colors duration-150'
              }
            >
              {t('workspacePane.codeChanges')}
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPaneWidth(isWide ? DEFAULT_PANE_WIDTH : EXPANDED_PANE_WIDTH);
              }}
              aria-label={isWide ? t('workspacePane.restoreAria') : t('workspacePane.expandAria')}
              title={isWide ? t('workspacePane.restoreAria') : t('workspacePane.expandAria')}
              className="px-2 py-1 rounded-lg border border-[var(--card-border)] hover:bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150"
            >
              {isWide ? t('workspacePane.restore') : t('workspacePane.expand')}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('workspacePane.collapse')}
              className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] shrink-0"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col min-h-0">
          {activeTab === 'dag' ? (
            <PlanDagTab
              dagState={dagState}
              dagHistory={dagHistory}
              activeDagRunId={activeDagRunId}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectDagNode}
              onOpenDagRun={onOpenDagRun}
              onToggleFavoriteDagRun={onToggleFavoriteDagRun}
              onRenameDagRun={onRenameDagRun}
              onDeleteDagRun={onDeleteDagRun}
            />
          ) : null}

          {activeTab === 'changes' ? (
            <CodeChangesTab
              files={diffFiles}
              selectedFilePath={selectedDiffFilePath}
              dagRun={dagRun}
              branchLabel={branchLabel}
              mutationsLocked={mutationsLocked}
              isConverging={isConverging}
              isSettling={isSettling}
              gateError={gateError}
              onSelectFile={onSelectDiffFile}
              onConvergeCandidate={onConvergeCandidate}
              onForgeSettle={onForgeSettle}
            />
          ) : null}
        </div>
      </div>

      {/* Quiet technical footer (revisions & SSE cursor hidden from center header) */}
      <footer className="px-4 py-2 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)] font-mono shrink-0">
        <span className="truncate">
          {footerMeta.forgeDagRevision !== null
            ? `Forge dagRev #${String(footerMeta.forgeDagRevision)}`
            : 'Forge dagRev --'}{' '}
          ·{' '}
          {footerMeta.governanceRevision !== null
            ? `Gov rev #${String(footerMeta.governanceRevision)}`
            : 'Gov rev --'}
        </span>
        <span className="tabular-nums shrink-0">
          {footerMeta.sseEpoch !== null && footerMeta.sseSequence !== null
            ? `SSE e${String(footerMeta.sseEpoch)} · #${String(footerMeta.sseSequence)}`
            : 'SSE idle'}
        </span>
      </footer>
    </aside>
  );
}

export const RightWorkspacePane = memo(RightWorkspacePaneImpl);
