import { describe, expect, it } from 'vitest';

import {
  verifyRepositoryArchitecture,
  withTempFixtureRepository,
} from '../../scripts/verify-architecture.mjs';

function repeatStatements(count: number, prefix = 'v'): string {
  return Array.from({ length: count }, (_, idx) => `  const ${prefix}${idx} = ${idx};`).join('\n');
}

describe('TypeScript Harness 2026-11-24 architecture & complexity verifier', () => {
  it(
    'verifies the live heterarchy-page repository with zero runtime cycles and zero unresolved edges',
    async () => {
      const result = await verifyRepositoryArchitecture();
      expect(result.ok).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.summary?.productionFiles).toBeGreaterThanOrEqual(81);
      expect(result.summary?.runtimeCycles).toBe(0);
      expect(result.summary?.unresolvedEdges).toBe(0);
    },
    15_000,
  );

  it('passes clean small modules and fails closed on empty production coverage or missing TS6 analyzer', async () => {
    await withTempFixtureRepository(
      {
        files: {
          'src/shared/math.ts': 'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
        },
      },
      async ({ verify }) => {
        const clean = await verify();
        expect(clean.ok).toBe(true);
        expect(clean.summary?.productionFiles).toBe(1);
      },
    );

    await withTempFixtureRepository({ files: {} }, async ({ verify }) => {
      const empty = await verify();
      expect(empty.ok).toBe(false);
      expect(empty.errors.some((e) => e.includes('Empty production source coverage'))).toBe(true);
    });

    await withTempFixtureRepository(
      {
        apiModule: '@nonexistent/missing-ts6-api',
        files: { 'src/index.ts': 'export const ok = 1;\n' },
      },
      async ({ verify }) => {
        const missingApi = await verify();
        expect(missingApi.ok).toBe(false);
        expect(missingApi.errors.some((e) => e.includes('Missing or broken architecture analyzer'))).toBe(
          true,
        );
      },
    );
  });

  it('rejects oversized >1000-line files and blocks inline eslint-disable suppression bypasses', async () => {
    const bodyLines = Array.from({ length: 1005 }, (_, idx) => `export const item${idx} = ${idx};`).join(
      '\n',
    );
    await withTempFixtureRepository(
      {
        excludedPaths: [{ path: 'src/generated', reason: 'Generated OpenAPI schema output' }],
        files: {
          'src/huge.ts': `/* eslint-disable max-lines */\n${bodyLines}\n`,
          'src/generated/ignoredGen.ts': `${bodyLines}\n`,
        },
      },
      async ({ verify }) => {
        const res = await verify();
        expect(res.ok).toBe(false);
        expect(res.summary?.productionFiles).toBe(1);
        expect(res.errors.some((e) => e.includes('fileLines violation at src/huge.ts'))).toBe(true);
        expect(res.errors.some((e) => e.includes('ignoredGen.ts'))).toBe(false);
      },
    );
  });

  it('distinguishes semantic JSX-returning React components from PascalCase non-JSX functions', async () => {
    await withTempFixtureRepository(
      {
        files: {
          'src/renderer/ViewCard.tsx': [
            'export function ViewCard() {',
            repeatStatements(175, 'row'),
            '  return <section>{row0}</section>;',
            '}',
          ].join('\n'),
          'src/renderer/PascalHelper.tsx': [
            'export function BuildDataPayload() {',
            repeatStatements(175, 'field'),
            '  return field0;',
            '}',
          ].join('\n'),
        },
      },
      async ({ verify }) => {
        const res = await verify();
        expect(res.ok).toBe(false);
        expect(
          res.errors.some((e) =>
            e.includes('functionLines violation at src/renderer/PascalHelper.tsx#BuildDataPayload'),
          ),
        ).toBe(true);
        expect(res.errors.some((e) => e.includes('ViewCard'))).toBe(false);
      },
    );
  });

  it('enforces numerical non-growth in ratchet mode while permitting debt reduction', async () => {
    const makeLegacyFn = (stmtCount: number) =>
      ['export function legacyController() {', repeatStatements(stmtCount, 'step'), '  return step0;', '}'].join(
        '\n',
      );

    await withTempFixtureRepository(
      {
        mode: 'ratchet',
        files: {
          'src/legacy.ts': makeLegacyFn(165),
        },
      },
      async ({ verify, writeFiles }) => {
        const initial = await verify({ writeBaseline: true });
        expect(initial.ok).toBe(true);
        expect(initial.summary?.ratchetedDebtCount).toBe(1);

        // +1 statement growth above reviewed ceiling must fail
        writeFiles({ 'src/legacy.ts': makeLegacyFn(166) });
        const grown = await verify();
        expect(grown.ok).toBe(false);
        expect(grown.errors.some((e) => e.includes('Ratchet regression (functionLines)'))).toBe(true);

        // Debt reduction below baseline ceiling must pass
        writeFiles({ 'src/legacy.ts': makeLegacyFn(155) });
        const reduced = await verify();
        expect(reduced.ok).toBe(true);
      },
    );
  });

  it('fails on runtime dependency cycles while separating type-only cycles', async () => {
    await withTempFixtureRepository(
      {
        files: {
          'src/a.ts': "import { bVal } from './b';\nexport const aVal = bVal + 1;\n",
          'src/b.ts': "import { aVal } from './a';\nexport const bVal = aVal + 1;\n",
        },
      },
      async ({ verify }) => {
        const runtimeCycle = await verify();
        expect(runtimeCycle.ok).toBe(false);
        expect(runtimeCycle.errors.some((e) => e.includes('Forbidden runtime dependency cycle'))).toBe(
          true,
        );
      },
    );

    await withTempFixtureRepository(
      {
        files: {
          'src/typeA.ts': "import type { BShape } from './typeB';\nexport interface AShape { b?: BShape }\nexport const aConst = 1;\n",
          'src/typeB.ts': "import type { AShape } from './typeA';\nexport interface BShape { a?: AShape }\nexport const bConst = 2;\n",
        },
      },
      async ({ verify }) => {
        const typeOnly = await verify();
        expect(typeOnly.ok).toBe(true);
        expect(typeOnly.summary?.runtimeCycles).toBe(0);
        expect(typeOnly.summary?.typeOnlyCycles).toBe(1);
      },
    );
  });

  it('catches alias/barrel re-export process-boundary leaks, unresolved imports, and computed dynamic imports', async () => {
    await withTempFixtureRepository(
      {
        productionRoots: ['src/main', 'src/renderer', 'src/shared'],
        tsconfigJson: {
          compilerOptions: {
            target: 'ES2023',
            module: 'ESNext',
            moduleResolution: 'bundler',
            baseUrl: '.',
            paths: {
              '@shared/*': ['src/shared/*'],
            },
          },
          include: ['src/**/*'],
        },
        files: {
          'src/main/secretHost.ts': "import { readFileSync } from 'node:fs';\nexport const hostFlag = typeof readFileSync;\n",
          'src/shared/barrel.ts': "export { hostFlag } from '../main/secretHost';\n",
          'src/renderer/screen.ts': [
            "import { hostFlag } from '@shared/barrel';",
            "import { missingThing } from './doesNotExist';",
            'export async function loadPlugin(name: string) {',
            '  return import(name);',
            '}',
            'export const val = [hostFlag, missingThing];',
          ].join('\n'),
        },
      },
      async ({ verify }) => {
        const res = await verify();
        expect(res.ok).toBe(false);
        expect(res.errors.some((e) => e.includes('src/shared cannot depend on src/main'))).toBe(true);
        expect(res.errors.some((e) => e.includes('Transitive'))).toBe(true);
        expect(res.errors.some((e) => e.includes("Unresolved internal import in src/renderer/screen.ts:2 -> './doesNotExist'"))).toBe(
          true,
        );
        expect(res.errors.some((e) => e.includes('computed-dynamic-import'))).toBe(true);
      },
    );
  });

  it('accepts valid bounded exceptions and rejects expired, over-bound, or self-approved exceptions', async () => {
    const oversizedFn = [
      'export function parserEngine() {',
      repeatStatements(165, 'tok'),
      '  return tok0;',
      '}',
    ].join('\n');

    await withTempFixtureRepository(
      {
        exceptions: [
          {
            rule: 'functionLines',
            scope: 'src/parser.ts#parserEngine',
            approvedBound: 180,
            reason: 'Cohesive state-machine tokenizer table',
            owner: 'dev-author',
            approval: 'architecture-reviewer',
            compensatingVerification: 'tests/unit/parser.test.ts',
            reviewBy: '2027-03-01',
          },
        ],
        files: { 'src/parser.ts': oversizedFn },
      },
      async ({ verify }) => {
        const valid = await verify({ todayUtc: '2026-11-24' });
        expect(valid.ok).toBe(true);

        const expired = await verify({ todayUtc: '2027-03-02' });
        expect(expired.ok).toBe(false);
        expect(expired.errors.some((e) => e.includes('expired or invalid'))).toBe(true);
      },
    );

    await withTempFixtureRepository(
      {
        exceptions: [
          {
            rule: 'functionLines',
            scope: 'src/parser.ts#parserEngine',
            approvedBound: 155,
            reason: 'Understated bound',
            owner: 'dev-author',
            approval: 'dev-author',
            compensatingVerification: 'tests/unit/parser.test.ts',
            reviewBy: '2027-03-01',
          },
        ],
        files: { 'src/parser.ts': oversizedFn },
      },
      async ({ verify }) => {
        const selfApproved = await verify({ todayUtc: '2026-11-24' });
        expect(selfApproved.ok).toBe(false);
        expect(selfApproved.errors.some((e) => e.includes('self-approval'))).toBe(true);
      },
    );
  });
});
