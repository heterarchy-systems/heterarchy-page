import { useId, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ACCEPTANCE_CRITERIA_MAX_COUNT,
  ACCEPTANCE_CRITERION_TEXT_MAX_LENGTH,
  countCriterionTextChars,
} from '../../api/dagRunAcceptanceCriteria';
import { TW_INPUT } from '../../styles/twTokens';
import { ChevronDownIcon, CloseIcon, PlusIcon } from '../icons/MonolineIcons';
import {
  addCriterionRow,
  evaluateAcceptanceDraft,
  removeCriterionRow,
  setCaptureBaseline,
  updateCriterionId,
  updateCriterionText,
  type AcceptanceCriteriaDraft,
  type AcceptanceCriterionDraftRow,
  type AcceptanceCriterionRowIssues,
} from './acceptanceCriteriaDraft';

export interface AcceptanceCriteriaEditorProps {
  readonly draft: AcceptanceCriteriaDraft;
  readonly onChange: (next: AcceptanceCriteriaDraft) => void;
  readonly disabled: boolean;
  readonly testIdPrefix: string;
}

const NO_ROW_ISSUES: AcceptanceCriterionRowIssues = { idIssue: null, textIssue: null };

const TOGGLE_CLASS =
  'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] transition-colors duration-150';
const TOGGLE_INVALID_CLASS =
  'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-soft)] text-[11px] font-semibold text-[var(--error)] transition-colors duration-150';
/** Criteria inputs live inside launch forms; Enter must not launch the run mid-edit. */
function keepEnterInField(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') event.preventDefault();
}

const SMALL_ACTION_CLASS =
  'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150';

function CriterionRowIssueText({
  row,
  issues,
  messageId,
}: {
  readonly row: AcceptanceCriterionDraftRow;
  readonly issues: AcceptanceCriterionRowIssues;
  readonly messageId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (issues.textIssue === null && issues.idIssue === null) {
    return null;
  }
  const messages: string[] = [];
  if (issues.textIssue === 'textTooLong') {
    messages.push(
      t('dag.acceptance.errors.textTooLong', {
        max: ACCEPTANCE_CRITERION_TEXT_MAX_LENGTH,
        count: countCriterionTextChars(row.text.trim()),
      }),
    );
  } else if (issues.textIssue !== null) {
    messages.push(t(`dag.acceptance.errors.${issues.textIssue}`));
  }
  if (issues.idIssue !== null) {
    messages.push(t(`dag.acceptance.errors.${issues.idIssue}`));
  }
  return (
    <p id={messageId} className="px-0.5 text-[11px] leading-snug text-[var(--error)]">
      {messages.join(' ')}
    </p>
  );
}

function CriterionRowEditor({
  row,
  index,
  issues,
  disabled,
  testIdPrefix,
  onChangeText,
  onChangeId,
  onRemove,
}: {
  readonly row: AcceptanceCriterionDraftRow;
  readonly index: number;
  readonly issues: AcceptanceCriterionRowIssues;
  readonly disabled: boolean;
  readonly testIdPrefix: string;
  readonly onChangeText: (text: string) => void;
  readonly onChangeId: (id: string) => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const messageId = useId();
  const ordinal = index + 1;
  const textInvalid = issues.textIssue !== null;
  const idInvalid = issues.idIssue !== null;
  const describedBy = textInvalid || idInvalid ? messageId : undefined;
  return (
    <li
      data-testid={`${testIdPrefix}-row-${String(ordinal)}`}
      className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-2 space-y-1"
    >
      <div className="flex items-center gap-1.5">
        <div className="flex-1 min-w-0">
          <input
            type="text"
            data-testid={`${testIdPrefix}-text-${String(ordinal)}`}
            aria-label={t('dag.acceptance.textLabel', { index: ordinal })}
            aria-invalid={textInvalid}
            aria-describedby={describedBy}
            placeholder={t('dag.acceptance.textPlaceholder')}
            value={row.text}
            disabled={disabled}
            onKeyDown={keepEnterInField}
            onChange={(event) => {
              onChangeText(event.target.value);
            }}
            className={TW_INPUT}
          />
        </div>
        <div className="w-32 shrink-0">
          <input
            type="text"
            data-testid={`${testIdPrefix}-id-${String(ordinal)}`}
            aria-label={t('dag.acceptance.idLabel', { index: ordinal })}
            aria-invalid={idInvalid}
            aria-describedby={describedBy}
            spellCheck={false}
            value={row.id}
            disabled={disabled}
            onKeyDown={keepEnterInField}
            onChange={(event) => {
              onChangeId(event.target.value);
            }}
            className={`${TW_INPUT} font-mono`}
          />
        </div>
        <button
          type="button"
          aria-label={t('dag.acceptance.removeAria', { index: ordinal })}
          disabled={disabled}
          onClick={onRemove}
          className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45 shrink-0"
        >
          <CloseIcon className="w-3 h-3" />
        </button>
      </div>
      <CriterionRowIssueText row={row} issues={issues} messageId={messageId} />
    </li>
  );
}

function BaselineCaptureOption({
  draft,
  filledCount,
  disabled,
  testIdPrefix,
  onChange,
}: {
  readonly draft: AcceptanceCriteriaDraft;
  readonly filledCount: number;
  readonly disabled: boolean;
  readonly testIdPrefix: string;
  readonly onChange: (next: AcceptanceCriteriaDraft) => void;
}): ReactElement {
  const { t } = useTranslation();
  const available = filledCount > 0;
  return (
    <label className="flex items-start gap-2 px-0.5 select-none">
      <input
        type="checkbox"
        data-testid={`${testIdPrefix}-baseline`}
        checked={draft.captureBaseline && available}
        disabled={disabled || !available}
        onChange={(event) => {
          onChange(setCaptureBaseline(draft, event.target.checked));
        }}
        className="mt-0.5 accent-[var(--foreground)]"
      />
      <span className="space-y-0.5">
        <span className="block text-xs text-[var(--foreground)]">
          {t('dag.acceptance.captureBaseline')}
        </span>
        <span className="block text-[11px] leading-snug text-[var(--muted-foreground)]">
          {available
            ? t('dag.acceptance.captureBaselineHint')
            : t('dag.acceptance.captureBaselineNeedsCriterion')}
        </span>
      </span>
    </label>
  );
}

/**
 * Optional, collapsed-by-default acceptance criteria editor shared by every DAG launch form.
 * Validation follows the frozen launch contract; blank rows are ignored.
 */
export function AcceptanceCriteriaEditor({
  draft,
  onChange,
  disabled,
  testIdPrefix,
}: AcceptanceCriteriaEditorProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const evaluation = evaluateAcceptanceDraft(draft);
  const invalid = evaluation.resolution.kind === 'invalid';
  const atCap = draft.rows.length >= ACCEPTANCE_CRITERIA_MAX_COUNT;
  const toggleLabel = invalid
    ? t('dag.acceptance.toggleInvalid')
    : evaluation.filledCount > 0
      ? t('dag.acceptance.toggleCount', { count: evaluation.filledCount })
      : t('dag.acceptance.title');

  return (
    <div data-testid={testIdPrefix} className="space-y-2">
      <button
        type="button"
        data-testid={`${testIdPrefix}-toggle`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((prev) => !prev);
        }}
        className={invalid ? TOGGLE_INVALID_CLASS : TOGGLE_CLASS}
      >
        <span>{toggleLabel}</span>
        <ChevronDownIcon className="w-3 h-3 shrink-0" />
      </button>
      {open ? (
        <div
          id={panelId}
          className="p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] space-y-2"
        >
          <p className="px-0.5 text-[11px] leading-snug text-[var(--muted-foreground)]">
            {t('dag.acceptance.hint')}
          </p>
          {draft.rows.length > 0 ? (
            <ol className="space-y-1.5">
              {draft.rows.map((row, index) => (
                <CriterionRowEditor
                  key={row.key}
                  row={row}
                  index={index}
                  issues={evaluation.issuesByKey.get(row.key) ?? NO_ROW_ISSUES}
                  disabled={disabled}
                  testIdPrefix={testIdPrefix}
                  onChangeText={(text) => {
                    onChange(updateCriterionText(draft, row.key, text));
                  }}
                  onChangeId={(id) => {
                    onChange(updateCriterionId(draft, row.key, id));
                  }}
                  onRemove={() => {
                    onChange(removeCriterionRow(draft, row.key));
                  }}
                />
              ))}
            </ol>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid={`${testIdPrefix}-add`}
              disabled={disabled || atCap}
              onClick={() => {
                onChange(addCriterionRow(draft));
              }}
              className={SMALL_ACTION_CLASS}
            >
              <PlusIcon className="w-3 h-3 shrink-0" />
              <span>{t('dag.acceptance.add')}</span>
            </button>
            {atCap ? (
              <span className="text-[11px] text-[var(--muted-foreground)]">
                {t('dag.acceptance.capReached', { max: ACCEPTANCE_CRITERIA_MAX_COUNT })}
              </span>
            ) : null}
          </div>
          <BaselineCaptureOption
            draft={draft}
            filledCount={evaluation.filledCount}
            disabled={disabled}
            testIdPrefix={testIdPrefix}
            onChange={onChange}
          />
        </div>
      ) : null}
    </div>
  );
}
