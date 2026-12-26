import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  type ArchitectureVerificationResult,
  verifyRepositoryArchitecture,
  type VerifyRepositoryArchitectureOptions,
} from '../../scripts/verify-architecture.mjs';

interface ArchitectureExceptionSpec {
  readonly rule: string;
  readonly scope: string;
  readonly approvedBound: number | string;
  readonly reason: string;
  readonly owner: string;
  readonly approval: string;
  readonly compensatingVerification: string;
  readonly reviewBy: string;
}

interface ArchitectureExclusionSpec {
  readonly path: string;
  readonly reason: string;
}

interface ArchitectureBudgetPair {
  readonly warning: number;
  readonly reviewRequired: number;
}

interface ArchitectureBudgetSpec {
  readonly fileLines: ArchitectureBudgetPair;
  readonly functionLines: ArchitectureBudgetPair;
  readonly componentLines: ArchitectureBudgetPair;
  readonly cyclomaticComplexity: ArchitectureBudgetPair;
  readonly blockDepth: ArchitectureBudgetPair;
}

interface TempFixtureRepositorySpec {
  readonly mode?: 'enforce' | 'ratchet';
  readonly productionRoots?: readonly string[];
  readonly excludedPaths?: readonly ArchitectureExclusionSpec[];
  readonly exceptions?: readonly ArchitectureExceptionSpec[];
  readonly budget?: ArchitectureBudgetSpec;
  readonly tsconfigJson?: Readonly<Record<string, unknown>>;
  readonly apiModule?: string;
  readonly files?: Readonly<Record<string, string>>;
}

interface TempFixtureRepositoryHandle {
  readonly repositoryRoot: string;
  readonly writeFiles: (files: Readonly<Record<string, string>>) => void;
  readonly verify: (
    options?: Omit<VerifyRepositoryArchitectureOptions, 'repositoryRoot'>,
  ) => Promise<ArchitectureVerificationResult>;
}

/** Runs `callback` against a throwaway repository the architecture verifier can be pointed at. */
export async function withTempFixtureRepository<T>(
  fixtureSpec: TempFixtureRepositorySpec,
  callback: (handle: TempFixtureRepositoryHandle) => Promise<T>,
): Promise<T> {
  const tempRoot = mkdtempSync(join(tmpdir(), 'heterarchy-arch-fixture-'));
  try {
    const defaultTsconfig = fixtureSpec.tsconfigJson ?? {
      compilerOptions: {
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'bundler',
        jsx: 'react-jsx',
        strict: true,
        types: [],
      },
      include: ['src/**/*'],
    };
    const defaultHarness = {
      project: { tsconfig: 'tsconfig.json', packageJson: 'package.json' },
      rules: { async: true },
      profiles: { react: true, nextjs: false },
      typescript: {
        mode: 'dual7-api6',
        compilerGeneration: 7,
        compilerPackage: 'ts7',
        apiGeneration: 6,
        apiModule: fixtureSpec.apiModule ?? 'typescript',
        mechanicalVerifier: 'shared-api6',
        projectVerifier: null,
        deprecatedOptionMigrationAllowlist: [],
        strictnessMigrationAllowlist: [],
        resources: { checkers: null, builders: null, singleThreadedDiagnostic: true },
      },
      architecture: {
        mode: fixtureSpec.mode ?? 'enforce',
        productionRoots: fixtureSpec.productionRoots ?? ['src'],
        excludedPaths: fixtureSpec.excludedPaths ?? [],
        projectVerifier: 'scripts/verify-architecture.mjs',
        budget: fixtureSpec.budget ?? {
          fileLines: { warning: 500, reviewRequired: 1000 },
          functionLines: { warning: 80, reviewRequired: 150 },
          componentLines: { warning: 200, reviewRequired: 400 },
          cyclomaticComplexity: { warning: 10, reviewRequired: 20 },
          blockDepth: { warning: 3, reviewRequired: 5 },
        },
        baseline: (fixtureSpec.mode ?? 'enforce') === 'ratchet' ? '.agents/architecture-baseline.json' : null,
        exceptions: fixtureSpec.exceptions ?? [],
      },
    };

    writeFileSync(
      join(tempRoot, 'package.json'),
      JSON.stringify({ name: 'arch-fixture', private: true, type: 'module' }, null, 2),
      'utf8',
    );
    writeFileSync(join(tempRoot, 'tsconfig.json'), JSON.stringify(defaultTsconfig, null, 2), 'utf8');
    const harnessDir = join(tempRoot, '.agents/typescript_dev_harness');
    mkdirSync(harnessDir, { recursive: true });
    writeFileSync(join(harnessDir, 'HARNESS.json'), JSON.stringify(defaultHarness, null, 2), 'utf8');

    const writeFixtureFiles = (filesRecord: Readonly<Record<string, string>>): void => {
      for (const [relPath, contents] of Object.entries(filesRecord)) {
        const full = join(tempRoot, relPath);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, contents, 'utf8');
      }
    };

    for (const rootDir of defaultHarness.architecture.productionRoots) {
      mkdirSync(join(tempRoot, rootDir), { recursive: true });
    }
    writeFixtureFiles(fixtureSpec.files ?? {});

    return await callback({
      repositoryRoot: tempRoot,
      writeFiles: writeFixtureFiles,
      verify: (opts = {}) =>
        verifyRepositoryArchitecture({
          repositoryRoot: tempRoot,
          ...opts,
        }),
    });
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}
