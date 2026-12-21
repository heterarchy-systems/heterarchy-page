import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { dagRunStateLabelKey } from '../common/dagRunStateLabels';
import { RefreshIcon } from '../icons/MonolineIcons';
import { formatDurationCompact, shortDigest } from './workbenchModel';
import type { WorkbenchLayoutMode, WorkbenchModel } from './workbenchTypes';

export interface DagWorkbenchHeaderProps {
  readonly model: WorkbenchModel;
  readonly projectDisplayName: string;
  readonly headingLevel: 'h1' | 'h2';
  readonly layoutMode: WorkbenchLayoutMode;
  readonly receiptOpen: boolean;
  readonly online: boolean;
  readonly onChangeLayout: (mode: WorkbenchLayoutMode) => void;
  readonly onToggleReceipt: () => void;
  readonly onRefresh?: (() => void) | undefined;
}

const STATE_DOT_CLASS: Readonly<Record<WorkbenchModel['state'], string>> = {
  SETTLED: 'bg-[var(--success)]',
  CANDIDATE_READY: 'bg-[var(--success)]',
  HUMAN_REVIEW: 'bg-[var(--warning)]',
  REPLAN_REQUESTED: 'bg-[var(--warning)]',
  ABORTED: 'bg-[var(--error)]',
  ACTIVE: 'bg-[var(--link)]',
  CONVERGING: 'bg-[var(--link)]',
};

function formatDateTime(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium' }).format(ms);
}

function IntegrityMetaChip({ model }: { readonly model: WorkbenchModel }): ReactElement | null {
  const { t } = useTranslation();
  if (model.convergedCommitOid === null) return null;
  const sameCommit =
    model.baselineCommitOid !== null && model.baselineCommitOid === model.convergedCommitOid;
  if (sameCommit) {
    return (
      <>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1 font-medium text-[var(--success)]">
          {t('dag.workbench.zeroDiffVerified', { sha: shortDigest(model.convergedCommitOid, 7) })}
        </span>
      </>
    );
  }
  return (
    <>
      <span aria-hidden="true">·</span>
      <span className="font-mono tabular-nums text-[var(--foreground)]">
        {t('dag.workbench.commitTransition', {
          from: shortDigest(model.baselineCommitOid, 7),
          to: shortDigest(model.convergedCommitOid, 7),
        })}
      </span>
    </>
  );
}

function SettlementReceiptDrawer({
  model,
  locale,
}: {
  readonly model: WorkbenchModel;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const sameCommit =
    model.baselineCommitOid !== null &&
    model.convergedCommitOid !== null &&
    model.baselineCommitOid === model.convergedCommitOid;
  const suffix = sameCommit ? ` ${t('dag.workbench.receiptZeroDiffSuffix')}` : '';
  const commitSummary =
    model.convergedCommitOid !== null
      ? `${shortDigest(model.baselineCommitOid, 12)} → ${shortDigest(model.convergedCommitOid, 12)}${suffix}`
      : shortDigest(model.baselineCommitOid, 12);
  const blake3 = model.convergedTreeBlake3Hex ?? model.baselineTreeBlake3Hex;

  return (
    <div
      data-testid="workbench-receipt-drawer"
      className="border-b border-[var(--card-border)] bg-[var(--secondary)] px-4 py-3 text-xs sm:px-5"
    >
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-[var(--muted-foreground)]">{t('executions.run')}</dt>
          <dd className="mt-0.5 break-all font-mono tabular-nums text-[var(--foreground)]">
            {model.runId}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted-foreground)]">
            {t('executions.created')} / {t('executions.updated')}
          </dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[var(--foreground)]">
            {formatDateTime(model.createdAtMs, locale)} · {formatDateTime(model.updatedAtMs, locale)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted-foreground)]">{t('dag.workbench.receiptCommitLabel')}</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[var(--foreground)]">{commitSummary}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted-foreground)]">{t('dag.workbench.receiptBlake3Label')}</dt>
          <dd
            className="mt-0.5 truncate font-mono tabular-nums text-[var(--foreground)]"
            title={blake3 ?? undefined}
          >
            {blake3 !== null ? shortDigest(blake3, 20) : t('dag.workbench.receiptNone')}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function LayoutModeToggle({
  layoutMode,
  onChangeLayout,
}: {
  readonly layoutMode: WorkbenchLayoutMode;
  readonly onChangeLayout: (mode: WorkbenchLayoutMode) => void;
}): ReactElement {
  const { t } = useTranslation();
  const activeCls = 'bg-[var(--primary)] text-[var(--primary-foreground)]';
  const idleCls = 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]';

  return (
    <div
      role="group"
      aria-label={t('dag.workbench.layoutAria')}
      className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--background)] p-0.5 text-xs"
    >
      <button
        type="button"
        data-testid="workbench-layout-stack"
        aria-pressed={layoutMode === 'stack'}
        onClick={() => { onChangeLayout('stack'); }}
        className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${TW_FOCUS_RING} ${
          layoutMode === 'stack' ? activeCls : idleCls
        }`}
      >
        {t('dag.workbench.layoutStack')}
      </button>
      <button
        type="button"
        data-testid="workbench-layout-split"
        aria-pressed={layoutMode === 'split'}
        onClick={() => { onChangeLayout('split'); }}
        className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${TW_FOCUS_RING} ${
          layoutMode === 'split' ? activeCls : idleCls
        }`}
      >
        {t('dag.workbench.layoutSplit')}
      </button>
    </div>
  );
}

function HeaderMetaStrip({
  model,
  projectDisplayName,
  locale,
}: {
  readonly model: WorkbenchModel;
  readonly projectDisplayName: string;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const durationLabel = formatDurationCompact(model.durationMs, locale);
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--muted-foreground)]">
      <span className="font-medium text-[var(--foreground)]">{projectDisplayName}</span>
      {model.totalNodes > 0 ? (
        <>
          <span aria-hidden="true">·</span>
          <span
            data-testid="workbench-nodes-completed"
            className="font-mono font-medium tabular-nums text-[var(--foreground)]"
          >
            {t('dag.workbench.nodesCompleted', {
              done: model.completedCount,
              total: model.totalNodes,
            })}
          </span>
        </>
      ) : null}
      <span aria-hidden="true">·</span>
      <span className="font-mono tabular-nums">
        {t('dag.workbench.turnsCompact', { used: model.totalTurnsUsed, max: model.maxTotalTurns })}
      </span>
      {durationLabel !== null ? (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{durationLabel}</span>
        </>
      ) : null}
      <IntegrityMetaChip model={model} />
      {model.settlementMode !== null ? (
        <>
          <span aria-hidden="true">·</span>
          <span data-testid="workbench-header-settlement-mode" className="text-[11px] font-medium">
            {t(
              model.settlementMode === 'FORGE_WORKTREE_COMMIT'
                ? 'dag.workbench.settlementModeWorktree'
                : 'dag.workbench.settlementModeReceipt',
            )}
          </span>
        </>
      ) : null}
      {model.settlementQuality === 'INDETERMINATE' ||
      model.settlementQuality === 'DEGRADED_PARTIAL_ROSTER' ? (
        <span
          data-testid="workbench-header-settlement-quality"
          className={`rounded-lg border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
            model.settlementQuality === 'INDETERMINATE'
              ? 'border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)]'
              : 'border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]'
          }`}
        >
          {t(
            model.settlementQuality === 'INDETERMINATE'
              ? 'dag.workbench.settlementQualityIndeterminate'
              : 'dag.workbench.settlementQualityDegraded',
          )}
        </span>
      ) : null}
    </div>
  );
}

export function DagWorkbenchHeader({
  model,
  projectDisplayName,
  headingLevel,
  layoutMode,
  receiptOpen,
  online,
  onChangeLayout,
  onToggleReceipt,
  onRefresh,
}: DagWorkbenchHeaderProps): ReactElement {
  const { t, i18n } = useTranslation();
  const stateLabel = t(dagRunStateLabelKey(model.state));
  const HeadingTag = headingLevel;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5 sm:px-5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--secondary)] px-2.5 py-0.5 text-xs font-semibold text-[var(--foreground)]">
              <span className={`size-2 rounded-full ${STATE_DOT_CLASS[model.state]}`} />
              <span>
                {stateLabel} · {model.state}
              </span>
            </span>
            <HeadingTag className="min-w-0 truncate text-base font-semibold tracking-tight text-[var(--foreground)]">
              {model.title}
            </HeadingTag>
          </div>
          <HeaderMetaStrip model={model} projectDisplayName={projectDisplayName} locale={i18n.language} />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <LayoutModeToggle layoutMode={layoutMode} onChangeLayout={onChangeLayout} />
          <button
            type="button"
            data-testid="workbench-receipt-toggle"
            aria-expanded={receiptOpen}
            onClick={onToggleReceipt}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
          >
            {t('dag.workbench.receiptToggle')}
          </button>
          {onRefresh !== undefined ? (
            <button
              type="button"
              disabled={!online}
              onClick={onRefresh}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] disabled:opacity-45 ${TW_FOCUS_RING}`}
            >
              <RefreshIcon className="size-3.5" />
              {t('common.refresh')}
            </button>
          ) : null}
        </div>
      </header>
      {receiptOpen ? <SettlementReceiptDrawer model={model} locale={i18n.language} /> : null}
    </>
  );
}
