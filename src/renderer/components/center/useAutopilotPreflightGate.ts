import { useEffect, useState } from 'react';
import type {
  AutopilotCoverageAnswerInput,
  AutopilotCoverageAxis,
  AutopilotCoverageQuestion,
  AutopilotPreflightCoverageRequest,
  AutopilotPreflightCoverageResponse,
  DagRunAcceptanceCriterionInput,
  DagRunLaunchAcceptance,
} from '../../api/types';
import {
  draftLaunchAcceptance,
  evaluateAcceptanceDraft,
  type AcceptanceCriteriaDraft,
} from './acceptanceCriteriaDraft';
import { describeError } from '../../api/gatewayErrors';

export type PreflightComposerMode = 'chat' | 'dag';

export type EvaluatePreflightCoverageFn = (
  request: AutopilotPreflightCoverageRequest,
  signal?: AbortSignal,
) => Promise<AutopilotPreflightCoverageResponse>;

export interface PendingAutopilotPreflightGate {
  readonly promptSnapshot: string;
  readonly missingAxes: readonly AutopilotCoverageAxis[];
  readonly questions: readonly AutopilotCoverageQuestion[];
  readonly explicitCriteria: readonly DagRunAcceptanceCriterionInput[];
  readonly accumulatedAnswers: readonly AutopilotCoverageAnswerInput[];
}

export type AutopilotPreflightApplyResult =
  | { readonly shouldLaunch: false }
  | { readonly shouldLaunch: true; readonly launchAcceptance?: DagRunLaunchAcceptance | undefined };

function mergeCoverageAnswers(
  prior: readonly AutopilotCoverageAnswerInput[],
  additions: readonly AutopilotCoverageAnswerInput[],
): readonly AutopilotCoverageAnswerInput[] {
  const byAxis = new Map<AutopilotCoverageAxis, string>();
  for (const item of prior) {
    byAxis.set(item.axis, item.answer);
  }
  for (const item of additions) {
    byAxis.set(item.axis, item.answer);
  }
  return Array.from(byAxis.entries()).map(([axis, answer]) => ({ axis, answer }));
}

export function buildExplicitCriteriaFromDraft(
  draft: AcceptanceCriteriaDraft,
): readonly DagRunAcceptanceCriterionInput[] {
  return draft.rows
    .map((row) => ({ id: row.id.trim(), text: row.text.trim() }))
    .filter((row) => row.id.length > 0 && row.text.length > 0);
}

function collectAnsweredCriteriaInputs(
  questions: readonly AutopilotCoverageQuestion[],
  answers: Readonly<Record<string, string>>,
): readonly AutopilotCoverageAnswerInput[] {
  const collected: AutopilotCoverageAnswerInput[] = [];
  for (const question of questions) {
    const value = (answers[question.axis] ?? '').trim();
    if (value.length > 0) {
      collected.push({ axis: question.axis, answer: value });
    }
  }
  return collected;
}

export function buildAcceptanceDraftFromCompiled(
  compiled: readonly DagRunAcceptanceCriterionInput[],
  captureBaseline: boolean,
): AcceptanceCriteriaDraft {
  return {
    rows: compiled.map((item, idx) => ({
      key: `preflight-${String(idx + 1)}`,
      id: item.id,
      idEdited: true,
      text: item.text,
    })),
    captureBaseline: compiled.length > 0 && captureBaseline,
    nextKey: compiled.length + 1,
  };
}

async function evaluatePreflightStep(params: {
  readonly evaluate: EvaluatePreflightCoverageFn;
  readonly goalPrompt: string;
  readonly explicitCriteria: readonly DagRunAcceptanceCriterionInput[];
  readonly interviewAnswers: readonly AutopilotCoverageAnswerInput[];
  readonly priorGate: PendingAutopilotPreflightGate | null;
}): Promise<
  | { readonly kind: 'halt'; readonly nextGate: PendingAutopilotPreflightGate }
  | { readonly kind: 'launch'; readonly criteria: readonly DagRunAcceptanceCriterionInput[] }
> {
  const response = await params.evaluate({
    goalPrompt: params.goalPrompt,
    explicitAcceptanceCriteria: params.explicitCriteria,
    interviewAnswers: params.interviewAnswers,
    skipInterview: false,
  });
  if (response.status === 'needs_interview' && !response.readyToLaunch) {
    const questions =
      response.interviewQuestions.length > 0
        ? response.interviewQuestions
        : (params.priorGate?.questions ?? []);
    if (questions.length > 0) {
      return {
        kind: 'halt',
        nextGate: {
          promptSnapshot: params.goalPrompt,
          missingAxes: response.missingAxes,
          questions,
          explicitCriteria: params.explicitCriteria,
          accumulatedAnswers: params.interviewAnswers,
        },
      };
    }
  }
  const criteria =
    response.compiledAcceptanceCriteria.length > 0
      ? response.compiledAcceptanceCriteria
      : params.explicitCriteria;
  return { kind: 'launch', criteria };
}

export function useAutopilotPreflightGate(params: {
  readonly executionMode: PreflightComposerMode;
  readonly onEvaluatePreflightCoverage: EvaluatePreflightCoverageFn | undefined;
  readonly onApplyCompiledAcceptance: (draft: AcceptanceCriteriaDraft) => void;
  readonly captureBaseline: boolean;
}) {
  const { executionMode, onEvaluatePreflightCoverage, onApplyCompiledAcceptance, captureBaseline } =
    params;
  const [pendingGate, setPendingGate] = useState<PendingAutopilotPreflightGate | null>(null);
  const [answers, setAnswers] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const dismissGate = (): void => {
    setPendingGate(null);
    setAnswers({});
    setErrorMessage(null);
  };

  useEffect(() => {
    if (executionMode !== 'dag' && pendingGate !== null) {
      queueMicrotask(() => {
        setPendingGate(null);
        setAnswers({});
        setErrorMessage(null);
      });
    }
  }, [executionMode, pendingGate]);

  const evaluateBeforeSubmit = async (input: {
    readonly goalPrompt: string;
    readonly explicitCriteria: readonly DagRunAcceptanceCriterionInput[];
  }): Promise<{ readonly haltForInterview: boolean; readonly launchAcceptance?: DagRunLaunchAcceptance | undefined }> => {
    if (onEvaluatePreflightCoverage === undefined) return { haltForInterview: false };
    setBusy(true);
    setErrorMessage(null);
    try {
      const step = await evaluatePreflightStep({
        evaluate: onEvaluatePreflightCoverage,
        goalPrompt: input.goalPrompt,
        explicitCriteria: input.explicitCriteria,
        interviewAnswers: [],
        priorGate: null,
      });
      if (step.kind === 'halt') {
        setPendingGate(step.nextGate);
        setAnswers({});
        return { haltForInterview: true };
      }
      return {
        haltForInterview: false,
        launchAcceptance: step.criteria.length > 0 ? { criteria: step.criteria, captureBaseline } : undefined,
      };
    } catch {
      // Fail-open when preflight diagnostics route is unavailable (e.g. legacy Gateway).
      return { haltForInterview: false };
    } finally {
      setBusy(false);
    }
  };

  const applyAnswersAndCompile = async (): Promise<AutopilotPreflightApplyResult> => {
    if (pendingGate === null || onEvaluatePreflightCoverage === undefined) return { shouldLaunch: false };
    const newAnswers = collectAnsweredCriteriaInputs(pendingGate.questions, answers);
    if (newAnswers.length === 0) return { shouldLaunch: false };
    const mergedAnswers = mergeCoverageAnswers(pendingGate.accumulatedAnswers, newAnswers);
    setBusy(true);
    setErrorMessage(null);
    try {
      const step = await evaluatePreflightStep({
        evaluate: onEvaluatePreflightCoverage,
        goalPrompt: pendingGate.promptSnapshot,
        explicitCriteria: pendingGate.explicitCriteria,
        interviewAnswers: mergedAnswers,
        priorGate: pendingGate,
      });
      if (step.kind === 'halt') {
        setPendingGate(step.nextGate);
        setAnswers({});
        return { shouldLaunch: false };
      }
      if (step.criteria.length > 0) {
        onApplyCompiledAcceptance(buildAcceptanceDraftFromCompiled(step.criteria, captureBaseline));
      }
      dismissGate();
      return {
        shouldLaunch: true,
        launchAcceptance: step.criteria.length > 0 ? { criteria: step.criteria, captureBaseline } : undefined,
      };
    } catch (error: unknown) {
      setErrorMessage(describeError(error, 'Preflight failed'));
      return { shouldLaunch: false };
    } finally {
      setBusy(false);
    }
  };

  const skipInterviewAndCompile = async (): Promise<DagRunLaunchAcceptance | undefined> => {
    if (pendingGate === null) return undefined;
    setBusy(true);
    setErrorMessage(null);
    try {
      if (onEvaluatePreflightCoverage !== undefined) {
        await onEvaluatePreflightCoverage({
          goalPrompt: pendingGate.promptSnapshot,
          explicitAcceptanceCriteria: pendingGate.explicitCriteria,
          interviewAnswers: [],
          skipInterview: true,
        }).catch(() => undefined);
      }
      const explicit = pendingGate.explicitCriteria;
      dismissGate();
      return explicit.length > 0 ? { criteria: explicit, captureBaseline } : undefined;
    } finally {
      setBusy(false);
    }
  };

  const evaluateOrDispatch = async (input: {
    readonly executionMode: PreflightComposerMode;
    readonly goalPrompt: string;
    readonly acceptanceDraft: AcceptanceCriteriaDraft;
    readonly onDispatchPrompt: (launchAcceptanceOverride?: DagRunLaunchAcceptance) => Promise<void>;
  }): Promise<void> => {
    const resolution = evaluateAcceptanceDraft(input.acceptanceDraft).resolution;
    const defaultAcceptance = input.executionMode === 'dag' ? draftLaunchAcceptance(resolution) : undefined;
    if (input.executionMode !== 'dag' || onEvaluatePreflightCoverage === undefined) {
      await input.onDispatchPrompt(defaultAcceptance);
      return;
    }
    const gateOutcome = await evaluateBeforeSubmit({
      goalPrompt: input.goalPrompt,
      explicitCriteria: buildExplicitCriteriaFromDraft(input.acceptanceDraft),
    });
    if (!gateOutcome.haltForInterview) {
      await input.onDispatchPrompt(gateOutcome.launchAcceptance ?? defaultAcceptance);
    }
  };

  return {
    pendingGate: executionMode === 'dag' ? pendingGate : null,
    answers,
    busy,
    errorMessage,
    setAnswerForAxis: (axis: AutopilotCoverageAxis, answer: string): void => {
      setAnswers((prev) => ({ ...prev, [axis]: answer }));
    },
    dismissGate,
    evaluateOrDispatch,
    applyAnswersAndCompile,
    skipInterviewAndCompile,
  };
}

export type AutopilotPreflightGateController = ReturnType<typeof useAutopilotPreflightGate>;
