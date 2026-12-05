import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, CheckIcon, PlayIcon } from '../icons/MonolineIcons';
import { createNullProtoRecord, isForbiddenPrototypeKey } from '../../../shared/decode';
import {
  formatSwarmUserDecisionReply,
  type SwarmUserDecisionPayload,
} from '../common/swarmUserDecisionUtils';

export interface SwarmUserDecisionCardProps {
  readonly payload: SwarmUserDecisionPayload;
  readonly disabled?: boolean | undefined;
  readonly onSubmitDecision: (formattedMessage: string) => void | Promise<void>;
}

function buildInitialSelections(
  payload: SwarmUserDecisionPayload,
): Readonly<Record<string, string>> {
  const initial = createNullProtoRecord<string>();
  for (const question of payload.questions) {
    const first = question.options[0];
    if (first !== undefined && !isForbiddenPrototypeKey(question.id)) {
      initial[question.id] = first;
    }
  }
  return initial;
}

export function SwarmUserDecisionCard({
  payload,
  disabled = false,
  onSubmitDecision,
}: SwarmUserDecisionCardProps): ReactElement {
  const { t } = useTranslation();
  const defaultSelections = useMemo(() => buildInitialSelections(payload), [payload]);
  const [selections, setSelections] = useState<Readonly<Record<string, string>>>(defaultSelections);
  const [customNote, setCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const effectiveSelections = useMemo(() => {
    const merged = createNullProtoRecord<string>();
    for (const [k, v] of Object.entries(defaultSelections)) {
      if (!isForbiddenPrototypeKey(k)) {
        merged[k] = v;
      }
    }
    for (const question of payload.questions) {
      if (isForbiddenPrototypeKey(question.id)) {
        continue;
      }
      const picked = Object.hasOwn(selections, question.id) ? selections[question.id] : undefined;
      if (picked !== undefined && question.options.includes(picked)) {
        merged[question.id] = picked;
      }
    }
    return merged;
  }, [defaultSelections, payload.questions, selections]);

  const handleSubmit = async (): Promise<void> => {
    if (disabled || submitting || submitted) {
      return;
    }
    const formatted = formatSwarmUserDecisionReply({
      payload,
      selections: effectiveSelections,
      customNote,
    });
    setSubmitting(true);
    try {
      await onSubmitDecision(formatted);
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      data-testid="swarm-user-decision-card"
      aria-label={t('swarm.decision.cardAria')}
      className="mt-3 rounded-2xl border border-[var(--warning)]/40 bg-[var(--card)] p-4 shadow-xs space-y-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--card-border)] pb-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <AlertIcon className="mt-0.5 size-4 shrink-0 text-[var(--warning)]" />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
                {t('swarm.decision.badge')}
              </span>
              <h3 className="text-sm font-semibold text-[var(--foreground)]">{payload.title}</h3>
            </div>
            {payload.summary !== undefined && payload.summary.length > 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">{payload.summary}</p>
            ) : null}
          </div>
        </div>
        {submitted ? (
          <span
            data-testid="swarm-user-decision-submitted-badge"
            className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]"
          >
            <CheckIcon className="size-3" />
            <span>{t('swarm.decision.submitted')}</span>
          </span>
        ) : null}
      </div>

      <div className="space-y-3">
        {payload.questions.map((question, qIdx) => {
          const selectedOption =
            (Object.hasOwn(effectiveSelections, question.id)
              ? effectiveSelections[question.id]
              : undefined) ??
            question.options[0] ??
            '';
          return (
            <div
              key={question.id}
              data-testid={`decision-question-${question.id}`}
              className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/55 p-3 space-y-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)] leading-relaxed">
                <span className="mr-1.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                  Q{String(qIdx + 1)}.
                </span>
                {question.question}
              </p>
              <div role="radiogroup" aria-label={question.question} className="flex flex-wrap gap-1.5">
                {question.options.map((option, optIdx) => {
                  const isSelected = selectedOption === option;
                  return (
                    <button
                      key={`${question.id}-opt-${String(optIdx)}`}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={disabled || submitting || submitted}
                      data-testid={`decision-option-${question.id}-${String(optIdx)}`}
                      onClick={() => {
                        setSelections((prev) => ({ ...prev, [question.id]: option }));
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                        isSelected
                          ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                          : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)]'
                      }`}
                    >
                      <span>{option}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-2 pt-1">
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('swarm.decision.customNoteLabel')}
          </span>
          <input
            type="text"
            data-testid="decision-custom-note"
            value={customNote}
            disabled={disabled || submitting || submitted}
            placeholder={t('swarm.decision.customNotePlaceholder')}
            onChange={(event) => {
              setCustomNote(event.target.value);
            }}
            className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none disabled:opacity-55"
          />
        </label>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            data-testid="swarm-user-decision-submit"
            disabled={disabled || submitting || submitted}
            onClick={() => {
              void handleSubmit();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--foreground)] px-3.5 py-2 text-xs font-semibold text-[var(--background)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <PlayIcon className="size-3.5 shrink-0" />
            <span>
              {t(
                submitted
                  ? 'swarm.decision.submitted'
                  : submitting
                    ? 'swarm.decision.submitting'
                    : 'swarm.decision.submitAndResume',
              )}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
