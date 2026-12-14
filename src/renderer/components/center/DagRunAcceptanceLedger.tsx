import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DagRunAcceptanceCriterion,
  DagRunAcceptanceCriterionStatus,
} from '../../api/types';
import { TW_SUB_CARD } from '../../styles/twTokens';
import {
  AlertIcon,
  BanSlashCircleIcon,
  CheckIcon,
  CloseIcon,
  ScheduledIcon,
} from '../icons/MonolineIcons';
import type { DagRunView } from '../types/uiModels';

const EVIDENCE_PREVIEW_CHARS = 200;

const STATUS_PRESENTATION: Readonly<
  Record<
    DagRunAcceptanceCriterionStatus,
    {
      readonly badgeClass: string;
      readonly Icon: (props: { readonly className?: string }) => ReactElement;
    }
  >
> = {
  MET: { badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]', Icon: CheckIcon },
  UNMET: { badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]', Icon: CloseIcon },
  UNOBSERVED: {
    badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    Icon: BanSlashCircleIcon,
  },
  PENDING: { badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]', Icon: ScheduledIcon },
};

function isHeldDisposition(run: DagRunView): boolean {
  return run.terminalDisposition === 'HOLD_UNRESOLVED' || run.terminalDisposition === 'NEEDS_USER_DECISION';
}

function CriterionEvidence({ evidence }: { readonly evidence: string }): ReactElement {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const long = evidence.length > EVIDENCE_PREVIEW_CHARS || /[\r\n]/.test(evidence);
  return (
    <div className="space-y-0.5">
      <p
        className={`text-[11px] leading-snug text-[var(--muted-foreground)] whitespace-pre-wrap break-words ${
          long && !expanded ? 'line-clamp-2' : ''
        }`}
      >
        <span className="font-semibold">{`${t('dag.acceptance.evidence')}: `}</span>
        {evidence}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded((prev) => !prev);
          }}
          className="text-[11px] font-medium text-[var(--link)] hover:underline"
        >
          {expanded ? t('dag.acceptance.showLess') : t('dag.acceptance.showMore')}
        </button>
      ) : null}
    </div>
  );
}

function CriterionLedgerRow({
  criterion,
}: {
  readonly criterion: DagRunAcceptanceCriterion;
}): ReactElement {
  const { t } = useTranslation();
  const { badgeClass, Icon } = STATUS_PRESENTATION[criterion.status];
  return (
    <li
      data-testid={`dag-acceptance-criterion-${criterion.id}`}
      data-status={criterion.status}
      className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 space-y-1"
    >
      <div className="flex items-start gap-2">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${badgeClass}`}
        >
          <Icon className="w-3 h-3 shrink-0" />
          <span>{t(`dag.acceptance.status.${criterion.status}`)}</span>
        </span>
        <span className="flex-1 min-w-0 text-xs text-[var(--foreground)] break-words">
          {criterion.text}
        </span>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)] shrink-0">
          {criterion.id}
        </span>
      </div>
      {criterion.evidence !== null && criterion.evidence.trim().length > 0 ? (
        <CriterionEvidence evidence={criterion.evidence} />
      ) : null}
    </li>
  );
}

/**
 * Inspection-authoritative acceptance criteria ledger for a DAG run. Only `MET` counts as passed;
 * `UNOBSERVED` (the Verifier did not check it) and `UNMET` both block delivery.
 */
export function DagRunAcceptanceLedger({
  run,
}: {
  readonly run: DagRunView | null | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const criteria = run?.acceptanceCriteria ?? [];
  if (run === null || run === undefined || criteria.length === 0) {
    return null;
  }
  const metCount = criteria.filter((criterion) => criterion.status === 'MET').length;
  const notPassedCount = criteria.length - metCount;
  const heldByCriteria = isHeldDisposition(run) && notPassedCount > 0;
  const hasUnobserved = criteria.some((criterion) => criterion.status === 'UNOBSERVED');

  return (
    <section
      aria-label={t('dag.acceptance.ledgerAria')}
      data-testid="dag-acceptance-ledger"
      className={`${TW_SUB_CARD} px-3.5 py-3 space-y-2`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--foreground)]">
          {t('dag.acceptance.title')}
        </h3>
        <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          {t('dag.acceptance.summary', { met: metCount, total: criteria.length })}
        </span>
      </header>
      {heldByCriteria ? (
        <div
          role="status"
          data-testid="dag-acceptance-held-reason"
          className="flex items-start gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] px-3.5 py-2 text-xs text-[var(--warning)]"
        >
          <AlertIcon className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t('dag.acceptance.heldReason', { count: notPassedCount, total: criteria.length })}
          </span>
        </div>
      ) : null}
      <ul className="space-y-1.5">
        {criteria.map((criterion) => (
          <CriterionLedgerRow key={criterion.id} criterion={criterion} />
        ))}
      </ul>
      {hasUnobserved ? (
        <p className="text-[11px] leading-snug text-[var(--muted-foreground)]">
          {t('dag.acceptance.notCheckedNote')}
        </p>
      ) : null}
    </section>
  );
}
