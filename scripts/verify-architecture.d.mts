export interface VerifyRepositoryArchitectureOptions {
  readonly repositoryRoot?: string;
  readonly configPath?: string | null;
  readonly writeBaseline?: boolean;
  readonly todayUtc?: string;
  readonly workspaceDependencyRoot?: string;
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

export interface ArchitectureExceptionSpec {
  readonly rule: string;
  readonly scope: string;
  readonly approvedBound: number | string;
  readonly reason: string;
  readonly owner: string;
  readonly approval: string;
  readonly compensatingVerification: string;
  readonly reviewBy: string;
}

export interface ArchitectureExclusionSpec {
  readonly path: string;
  readonly reason: string;
}

export interface ArchitectureBudgetPair {
  readonly warning: number;
  readonly reviewRequired: number;
}

export interface ArchitectureBudgetSpec {
  readonly fileLines: ArchitectureBudgetPair;
  readonly functionLines: ArchitectureBudgetPair;
  readonly componentLines: ArchitectureBudgetPair;
  readonly cyclomaticComplexity: ArchitectureBudgetPair;
  readonly blockDepth: ArchitectureBudgetPair;
}

export interface TempFixtureRepositorySpec {
  readonly mode?: 'enforce' | 'ratchet';
  readonly productionRoots?: readonly string[];
  readonly excludedPaths?: readonly ArchitectureExclusionSpec[];
  readonly exceptions?: readonly ArchitectureExceptionSpec[];
  readonly budget?: ArchitectureBudgetSpec;
  readonly tsconfigJson?: Readonly<Record<string, unknown>>;
  readonly apiModule?: string;
  readonly files?: Readonly<Record<string, string>>;
}

export interface TempFixtureRepositoryHandle {
  readonly repositoryRoot: string;
  readonly writeFiles: (files: Readonly<Record<string, string>>) => void;
  readonly verify: (
    options?: Omit<VerifyRepositoryArchitectureOptions, 'repositoryRoot'>,
  ) => Promise<ArchitectureVerificationResult>;
}

export function verifyRepositoryArchitecture(
  options?: VerifyRepositoryArchitectureOptions,
): Promise<ArchitectureVerificationResult>;

export function withTempFixtureRepository<T>(
  spec: TempFixtureRepositorySpec,
  callback: (handle: TempFixtureRepositoryHandle) => Promise<T>,
): Promise<T>;
