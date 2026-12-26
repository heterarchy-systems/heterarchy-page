export interface VerifyRepositoryArchitectureOptions {
  readonly repositoryRoot?: string;
  readonly writeBaseline?: boolean;
  readonly todayUtc?: string;
}

export interface ArchitectureVerificationSummary {
  readonly mode: 'enforce' | 'ratchet';
  readonly productionFiles: number;
  readonly eslintVersion: string;
  readonly typescriptApiVersion: string;
  readonly warningFindingCount: number;
  readonly ratchetedDebtCount: number;
  readonly runtimeCycles: number;
  readonly typeOnlyCycles: number;
  readonly unresolvedEdges: number;
}

export interface ArchitectureVerificationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly summary?: ArchitectureVerificationSummary;
}

export function verifyRepositoryArchitecture(
  options?: VerifyRepositoryArchitectureOptions,
): Promise<ArchitectureVerificationResult>;
