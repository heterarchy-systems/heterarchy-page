export type ExecutionModelFamily = 'gpt' | 'gemini' | 'claude';
export type ExecutionModelMode = ExecutionModelFamily | 'mixed';

export const EXECUTION_MODEL_FAMILIES: readonly ExecutionModelFamily[] = ['gpt', 'gemini', 'claude'];

export const EXECUTION_MODE_FAMILIES: Readonly<Record<ExecutionModelMode, readonly ExecutionModelFamily[]>> = {
  gpt: ['gpt'],
  gemini: ['gemini'],
  claude: ['claude'],
  mixed: EXECUTION_MODEL_FAMILIES,
};

export function executionModelExclusions(
  mode: ExecutionModelMode,
  excludedModelIds: readonly string[],
): readonly string[] {
  const familyExclusions = EXECUTION_MODEL_FAMILIES.filter(
    (family) => !EXECUTION_MODE_FAMILIES[mode].includes(family),
  );
  return [...new Set([...excludedModelIds, ...familyExclusions])];
}

export function isExecutionModelModeAllowed(mode: ExecutionModelMode, modelId: string): boolean {
  const id = modelId.trim().toLowerCase().replace(/^(?:agy|claude)\//, '');
  return EXECUTION_MODE_FAMILIES[mode].some((family) => id.startsWith(family + '-'));
}
