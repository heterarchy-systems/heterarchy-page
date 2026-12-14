import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AutopilotCoverageAxis,
  AutopilotCoverageQuestion,
  DagRunLaunchAcceptance,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_INPUT } from '../../styles/twTokens';
import { AutoSparkIcon, PlayIcon } from '../icons/MonolineIcons';
import type { AutopilotPreflightGateController } from './useAutopilotPreflightGate';

export interface AutopilotPreflightGateCardProps {
  readonly missingAxes: readonly AutopilotCoverageAxis[];
  readonly questions: readonly AutopilotCoverageQuestion[];
  readonly answers: Readonly<Record<string, string>>;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onChangeAnswer: (axis: AutopilotCoverageAxis, answer: string) => void;
  readonly onApplyAndLaunch: () => void;
  readonly onSkipAndLaunch: () => void;
  readonly onCancel: () => void;
}

export function AutopilotPreflightGateCard({
  missingAxes,
  questions,
  answers,
  busy,
  errorMessage,
  onChangeAnswer,
  onApplyAndLaunch,
  onSkipAndLaunch,
  onCancel,
}: AutopilotPreflightGateCardProps): ReactElement {
  const { t } = useTranslation();
  const hasAnyAnswer = questions.some((q) => (answers[q.axis] ?? '').trim().length > 0);

  return (
    <section
      data-testid="autopilot-preflight-gate-card"
      aria-label={t('composer.preflight.title')}
      className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-floating)] text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
            <AutoSparkIcon className="size-3.5 text-[var(--link)]" />
            <span>{t('composer.preflight.title')}</span>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('composer.preflight.subtitle')}
          </p>
        </div>
        {missingAxes.length > 0 ? (
          <span className="rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--warning)]">
            {t('composer.preflight.missingAxes', { axes: missingAxes.join(', ') })}
          </span>
        ) : null}
      </div>

      <div className="space-y-3">
        {questions.map((question) => {
          const currentAnswer = answers[question.axis] ?? '';
          return (
            <div
              key={question.axis}
              data-testid={`autopilot-preflight-question-${question.axis}`}
              className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 p-3"
            >
              <p className="font-medium text-[var(--foreground)]">{question.prompt}</p>
              <div className="flex flex-wrap gap-1.5">
                {question.suggestedOptions.map((opt, idx) => {
                  const selected = currentAnswer === opt;
                  return (
                    <button
                      key={`${question.axis}-${String(idx)}`}
                      type="button"
                      disabled={busy}
                      data-testid={`autopilot-preflight-option-${question.axis}-${String(idx)}`}
                      aria-pressed={selected}
                      onClick={() => {
                        onChangeAnswer(question.axis, opt);
                      }}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-left text-[11px] transition-colors ${
                        selected
                          ? 'border-[var(--foreground)] bg-[var(--foreground)] font-medium text-[var(--background)]'
                          : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--foreground)]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                data-testid={`autopilot-preflight-input-${question.axis}`}
                disabled={busy}
                value={currentAnswer}
                placeholder={t('composer.preflight.answerPlaceholder')}
                onChange={(event) => {
                  onChangeAnswer(question.axis, event.target.value);
                }}
                className={TW_INPUT}
              />
            </div>
          );
        })}
      </div>

      {errorMessage !== null ? (
        <p role="alert" className="text-[11px] text-[var(--error)]">
          {errorMessage}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          data-testid="autopilot-preflight-cancel-btn"
          disabled={busy}
          onClick={onCancel}
          className={`${TW_BTN_SECONDARY} cursor-pointer`}
        >
          {t('composer.preflight.cancel')}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="autopilot-preflight-skip-btn"
            disabled={busy}
            onClick={onSkipAndLaunch}
            className={`${TW_BTN_SECONDARY} cursor-pointer`}
          >
            {t('composer.preflight.skipLaunch')}
          </button>
          <button
            type="button"
            data-testid="autopilot-preflight-apply-btn"
            disabled={busy || !hasAnyAnswer}
            onClick={onApplyAndLaunch}
            className={`${TW_BTN_PRIMARY} cursor-pointer`}
          >
            <PlayIcon className="size-3.5 shrink-0" />
            <span>
              {t(busy ? 'composer.preflight.applying' : 'composer.preflight.applyAndLaunch')}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

/** Renders the preflight interview gate only when an active DAG submission is awaiting answers. */
export function AutopilotPreflightSection({
  controller,
  onDispatchPrompt,
}: {
  readonly controller: AutopilotPreflightGateController;
  readonly onDispatchPrompt: (launchAcceptanceOverride?: DagRunLaunchAcceptance) => Promise<void>;
}): ReactElement | null {
  if (controller.pendingGate === null) {
    return null;
  }
  return (
    <AutopilotPreflightGateCard
      missingAxes={controller.pendingGate.missingAxes}
      questions={controller.pendingGate.questions}
      answers={controller.answers}
      busy={controller.busy}
      errorMessage={controller.errorMessage}
      onChangeAnswer={controller.setAnswerForAxis}
      onCancel={controller.dismissGate}
      onSkipAndLaunch={() => {
        void (async () => {
          const explicit = await controller.skipInterviewAndCompile();
          await onDispatchPrompt(explicit);
        })();
      }}
      onApplyAndLaunch={() => {
        void (async () => {
          const outcome = await controller.applyAnswersAndCompile();
          if (outcome.shouldLaunch) {
            await onDispatchPrompt(outcome.launchAcceptance);
          }
        })();
      }}
    />
  );
}
