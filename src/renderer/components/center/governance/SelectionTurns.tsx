import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GovernanceTurn, SuccessorStatement } from '../../../api/organizationSuccessionTypes';
import { TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { verdictCandidate } from './successionRules';
import { TURN_STATE_KEYS, runCodeText } from './successionText';

/** A code in plain words, followed by the code itself in small secondary text. */
function CodeLine({ text, code, tone }: { readonly text: string; readonly code: string; readonly tone: 'error' | 'muted' }): ReactElement {
  return (
    <div className={`text-[11px] leading-relaxed ${tone === 'error' ? 'text-[var(--error)]' : 'text-[var(--muted-foreground)]'}`}>
      {text} <span className="font-mono text-[10px] text-[var(--muted-foreground)]">{code}</span>
    </div>
  );
}

function TurnState({ turn }: { readonly turn: GovernanceTurn }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-0.5">
      <div className="text-[var(--foreground)]">{t(TURN_STATE_KEYS[turn.state])}</div>
      {turn.failureCode !== null ? <CodeLine text={runCodeText(t, turn.failureCode)} code={turn.failureCode} tone="error" /> : null}
      {turn.lastReleaseCode !== null ? (
        <CodeLine
          text={t('organizationGovernance.turns.released', { count: turn.releaseCount, reason: runCodeText(t, turn.lastReleaseCode) })}
          code={turn.lastReleaseCode}
          tone="muted"
        />
      ) : null}
    </div>
  );
}

function TurnTime({ turn }: { readonly turn: GovernanceTurn }): ReactElement {
  const { t } = useTranslation();
  const start = formatDateTime(turn.createdAtMs);
  return (
    <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
      {turn.finishedAtMs === null
        ? t('organizationGovernance.turns.timeOpen', { start })
        : t('organizationGovernance.turns.timeRange', { start, end: formatDateTime(turn.finishedAtMs) })}
    </span>
  );
}

interface TurnsProps {
  readonly turns: readonly GovernanceTurn[];
  readonly statements: readonly SuccessorStatement[];
  readonly nameOf: ParticipantNamer;
}

function TurnRow({ turn, statements, nameOf }: Omit<TurnsProps, 'turns'> & { readonly turn: GovernanceTurn }): ReactElement {
  const { t } = useTranslation();
  const judged = verdictCandidate(statements, turn);
  const task =
    turn.subjectKind === 'SUCCESSOR_STATEMENT' || turn.subjectKind === 'ORCHESTRATOR_STATEMENT'
      ? t('organizationGovernance.turns.statement')
      : t('organizationGovernance.turns.verdict', { name: judged === null ? '' : nameOf(judged.participationId, judged.profileId) });
  const engine = turn.engine === null ? t('organizationGovernance.turns.notStarted') : [turn.engine, turn.model].filter((item) => item !== null).join(' · ');
  return (
    <tr data-testid={`turn-${turn.turnId}`} className="border-t border-[var(--card-border)] align-top">
      <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">{nameOf(turn.actor.participationId, turn.actor.profileId)}</th>
      <td className="py-2 pr-3 text-[var(--foreground)]">{task}</td>
      <td className="py-2 pr-3 font-mono text-[var(--muted-foreground)]">{engine}</td>
      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--muted-foreground)]">{turn.attempt}</td>
      <td className="py-2 pr-3"><TurnTime turn={turn} /></td>
      <td className="py-2"><TurnState turn={turn} /></td>
    </tr>
  );
}

/** Which agent did what for the selection, with which engine and model, and what failed. */
export function SelectionTurns({ turns, statements, nameOf }: TurnsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('organizationGovernance.turns.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.turns.title')}</h3>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.turns.hint')}</p>
      </div>
      {turns.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.turns.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[11px] text-[var(--muted-foreground)]">
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.turns.agent')}</th>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.turns.task')}</th>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.turns.engine')}</th>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.turns.attempt')}</th>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.turns.time')}</th>
                <th scope="col" className="pb-1.5 font-medium">{t('organizationGovernance.turns.state')}</th>
              </tr>
            </thead>
            <tbody>
              {turns.map((turn) => <TurnRow key={turn.turnId} turn={turn} statements={statements} nameOf={nameOf} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
