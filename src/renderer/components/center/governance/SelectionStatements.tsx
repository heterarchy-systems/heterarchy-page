import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { StatementSections, SuccessorCriterion, SuccessorStatement } from '../../../api/organizationSuccessionTypes';
import { TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import type { JudgingStage } from './governanceView';
import { CRITERION_KEYS, INVALID_REASON_KEYS, JUDGMENT_KEYS } from './successionText';

const SECTION_ORDER = ['goal', 'plan', 'risks', 'handover'] as const;
const CRITERION_ORDER: readonly SuccessorCriterion[] = ['GOAL', 'PLAN', 'RISKS', 'HANDOVER'];
const SECTION_KEYS = {
  goal: 'organizationGovernance.statements.section.goal',
  plan: 'organizationGovernance.statements.section.plan',
  risks: 'organizationGovernance.statements.section.risks',
  handover: 'organizationGovernance.statements.section.handover',
} as const satisfies Record<(typeof SECTION_ORDER)[number], string>;

function Sections({ sections }: { readonly sections: StatementSections }): ReactElement {
  const { t } = useTranslation();
  return (
    <dl className="space-y-2">
      {SECTION_ORDER.map((key) => (
        <div key={key} className="space-y-0.5">
          <dt className="text-[11px] font-medium text-[var(--muted-foreground)]">{t(SECTION_KEYS[key])}</dt>
          <dd className="text-xs text-[var(--foreground)] leading-relaxed whitespace-pre-wrap">{sections[key]}</dd>
        </div>
      ))}
      <div className="space-y-0.5">
        <dt className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organizationGovernance.statements.citations')}</dt>
        <dd className="flex flex-wrap gap-1.5">
          {sections.citations.map((id) => (
            <span key={id} title={id} className="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-mono text-[var(--muted-foreground)]">
              {id.slice(0, 8)}
            </span>
          ))}
        </dd>
      </div>
    </dl>
  );
}

const UNJUDGED_KEYS = {
  open: 'organizationGovernance.statements.awaiting',
  voided: 'organizationGovernance.statements.unjudgedVoided',
  closed: 'organizationGovernance.statements.unjudged',
} as const satisfies Record<JudgingStage, string>;

/**
 * The verifier's judgment per criterion with its evidence. With none: waiting while open, never judged when
 * the selection was voided, and counted as not met once it closed otherwise.
 */
function Judgments({ statement, stage }: { readonly statement: SuccessorStatement; readonly stage: JudgingStage }): ReactElement {
  const { t } = useTranslation();
  if (statement.judgments.length === 0) {
    return <p className="text-[11px] text-[var(--muted-foreground)]">{t(UNJUDGED_KEYS[stage])}</p>;
  }
  const ordered = CRITERION_ORDER.flatMap((criterion) => statement.judgments.filter((item) => item.criterion === criterion));
  return (
    <ul data-testid={`judgments-${statement.candidate.participationId}`} className="space-y-1.5">
      {ordered.map((item) => (
        <li key={item.criterion} className="space-y-0.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <span className="text-[var(--foreground)]">{t(CRITERION_KEYS[item.criterion])}</span>
            <span className={item.judgment === 'MET' ? 'font-medium text-[var(--success)]' : 'font-medium text-[var(--error)]'}>
              {t(JUDGMENT_KEYS[item.judgment])}
            </span>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{item.evidence ?? t('organizationGovernance.statements.noEvidence')}</p>
        </li>
      ))}
    </ul>
  );
}

/** A statement as written: its decline, why it was not valid, or its sections with the verifier's judgments. */
export function StatementBody({ statement, stage }: { readonly statement: SuccessorStatement; readonly stage: JudgingStage }): ReactElement {
  const { t } = useTranslation();
  if (statement.state === 'DECLINED') {
    return <p className="text-xs text-[var(--foreground)]">{t('organizationGovernance.statements.declined', { reason: statement.declineReason ?? '' })}</p>;
  }
  if (statement.sections === null) {
    const reason = statement.invalidReason === null ? '' : t(INVALID_REASON_KEYS[statement.invalidReason]);
    return <p className="text-xs text-[var(--error)]">{t('organizationGovernance.statements.invalid', { reason })}</p>;
  }
  return (
    <div className="space-y-3">
      <Sections sections={statement.sections} />
      <div className="space-y-1.5">
        <h5 className="text-[11px] font-semibold text-[var(--foreground)]">{t('organizationGovernance.statements.judgments')}</h5>
        <Judgments statement={statement} stage={stage} />
      </div>
    </div>
  );
}

/** Each candidate's own statement (or decline, or why it was not accepted) and the verifier's judgments. */
export function SelectionStatements({ statements, stage, nameOf }: {
  readonly statements: readonly SuccessorStatement[];
  readonly stage: JudgingStage;
  readonly nameOf: ParticipantNamer;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('organizationGovernance.statements.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.statements.title')}</h3>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.statements.hint')}</p>
      </div>
      {statements.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.statements.empty')}</p>
      ) : (
        <ul className="space-y-2">
          {statements.map((statement) => (
            <li key={statement.turnId} data-testid={`statement-${statement.candidate.participationId}`} className={`${TW_SUB_CARD} p-3.5 space-y-2`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-xs font-semibold text-[var(--foreground)]">{nameOf(statement.candidate.participationId, statement.candidate.profileId)}</h4>
                <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
                  {t('organizationGovernance.statements.recordedAt', { time: formatDateTime(statement.recordedAtMs) })}
                </span>
              </div>
              <StatementBody statement={statement} stage={stage} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
