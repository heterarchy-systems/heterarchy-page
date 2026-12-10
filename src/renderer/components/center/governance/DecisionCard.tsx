import { useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { MissionConfirmDialog } from '../missions/MissionConfirmDialog';
import { useMissionAction } from '../missions/useMissionAction';
import { describeSuccessionError } from './governanceErrors';
import { ownerDecisionElementId } from './governanceView';

/** One answer the server allows, in words: what it is called and what it does. */
export interface DecisionOption<R extends string> {
  readonly resolution: R;
  readonly label: string;
  readonly consequence: string;
  readonly reversibility?: string;
  /** Asks once more with this title before answering; null answers at once. */
  readonly confirmTitle: string | null;
  /** The confirmation reads as a weighty, hard-to-undo step. */
  readonly danger: boolean;
  /** Waiting for something the owner must still choose (for example the candidate to appoint). */
  readonly disabled?: boolean;
}

/**
 * An open owner decision, in the order the owner reads it: the question, the facts, the answers (each with
 * what it does), then the footer (what happens if nothing is chosen). No answer is chosen or focused in
 * advance; the server's refusal (for example a decision already made) is shown as is.
 */
export function DecisionCard<R extends string>(props: {
  readonly decisionId: string;
  readonly openedAtMs: number;
  readonly heading: string;
  readonly body: ReactNode;
  readonly options: readonly DecisionOption<R>[];
  /** The organization is active, so the owner may answer. */
  readonly actionable: boolean;
  readonly onAnswer: (resolution: R) => Promise<unknown>;
  readonly footer?: ReactNode;
  readonly statusNotice?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const action = useMissionAction(describeSuccessionError);
  const [confirming, setConfirming] = useState<DecisionOption<R> | null>(null);
  const { heading } = props;
  const answer = (option: DecisionOption<R>): void => {
    action.run(async () => {
      await props.onAnswer(option.resolution);
    });
  };
  return (
    <div
      id={ownerDecisionElementId(props.decisionId)}
      tabIndex={-1}
      role="group"
      aria-label={heading}
      data-testid="owner-decision"
      className="space-y-3 px-3.5 py-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--warning)]"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-xs font-semibold text-[var(--foreground)]">{heading}</h4>
          <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
            {t('organizationGovernance.decision.openedAt', { time: formatDateTime(props.openedAtMs) })}
          </span>
        </div>
        {props.body}
      </div>
      <ul className="space-y-2">
        {props.options.map((option) => (
          <li key={option.resolution} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              data-resolution={option.resolution}
              disabled={!props.actionable || action.busy || option.disabled === true}
              onClick={() => {
                if (option.confirmTitle !== null) setConfirming(option);
                else answer(option);
              }}
              className={TW_BTN_SECONDARY}
            >
              {option.label}
            </button>
            <div className="flex-1 min-w-0 space-y-0.5 text-[11px] text-[var(--muted-foreground)] leading-relaxed">
              <p>{option.consequence}</p>
              {option.reversibility !== undefined ? <p>{option.reversibility}</p> : null}
            </div>
          </li>
        ))}
      </ul>
      {props.footer}
      {props.statusNotice}
      <MissionActionFeedback state={action} />
      {confirming !== null ? (
        <MissionConfirmDialog
          title={confirming.confirmTitle ?? confirming.label}
          body={confirming.consequence}
          confirmLabel={confirming.label}
          danger={confirming.danger}
          busy={action.busy}
          onCancel={() => {
            setConfirming(null);
          }}
          onConfirm={() => {
            setConfirming(null);
            answer(confirming);
          }}
        />
      ) : null}
    </div>
  );
}
