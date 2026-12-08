import { useState, type ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { i18n } from '../../src/renderer/i18n';
import { AcceptanceCriteriaEditor } from '../../src/renderer/components/center/AcceptanceCriteriaEditor';
import {
  EMPTY_ACCEPTANCE_CRITERIA_DRAFT,
  evaluateAcceptanceDraft,
  type AcceptanceCriteriaDraft,
} from '../../src/renderer/components/center/acceptanceCriteriaDraft';
import { DagRunAcceptanceLedger } from '../../src/renderer/components/center/DagRunAcceptanceLedger';
import type { DagRunView } from '../../src/renderer/components/types/uiModels';

afterEach(() => {
  cleanup();
});

const PREFIX = 'test-acceptance';

function EditorHarness({
  onDraft,
}: {
  readonly onDraft: (draft: AcceptanceCriteriaDraft) => void;
}): ReactElement {
  const [draft, setDraft] = useState(EMPTY_ACCEPTANCE_CRITERIA_DRAFT);
  return (
    <AcceptanceCriteriaEditor
      draft={draft}
      onChange={(next) => {
        setDraft(next);
        onDraft(next);
      }}
      disabled={false}
      testIdPrefix={PREFIX}
    />
  );
}

function inputById(testId: string): HTMLInputElement {
  return screen.getByTestId<HTMLInputElement>(testId);
}

describe('AcceptanceCriteriaEditor', () => {
  it('suggests unique ids, reports contract violations inline, gates baseline capture, and caps at 12', () => {
    let latest: AcceptanceCriteriaDraft = EMPTY_ACCEPTANCE_CRITERIA_DRAFT;
    render(
      <EditorHarness
        onDraft={(draft) => {
          latest = draft;
        }}
      />,
    );

    const toggle = screen.getByTestId(`${PREFIX}-toggle`);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId(`${PREFIX}-add`)).toBeNull();
    fireEvent.click(toggle);

    const baseline = inputById(`${PREFIX}-baseline`);
    expect(baseline.disabled).toBe(true);

    fireEvent.click(screen.getByTestId(`${PREFIX}-add`));
    fireEvent.change(inputById(`${PREFIX}-text-1`), { target: { value: 'All unit tests pass' } });
    expect(inputById(`${PREFIX}-id-1`).value).toBe('all-unit-tests-pass');
    expect(inputById(`${PREFIX}-baseline`).disabled).toBe(false);

    fireEvent.click(screen.getByTestId(`${PREFIX}-add`));
    fireEvent.change(inputById(`${PREFIX}-text-2`), { target: { value: 'All unit tests pass' } });
    expect(inputById(`${PREFIX}-id-2`).value).toBe('all-unit-tests-pass-2');
    expect(evaluateAcceptanceDraft(latest).resolution.kind).toBe('ready');

    fireEvent.change(inputById(`${PREFIX}-id-2`), { target: { value: 'all-unit-tests-pass' } });
    const row2 = screen.getByTestId(`${PREFIX}-row-2`);
    expect(within(row2).getByText(i18n.t('dag.acceptance.errors.idDuplicate'))).toBeTruthy();
    expect(screen.getByTestId(`${PREFIX}-toggle`).textContent).toContain(
      i18n.t('dag.acceptance.toggleInvalid'),
    );
    expect(evaluateAcceptanceDraft(latest).resolution.kind).toBe('invalid');

    fireEvent.change(inputById(`${PREFIX}-id-2`), { target: { value: '-lint' } });
    expect(within(row2).getByText(i18n.t('dag.acceptance.errors.idFormat'))).toBeTruthy();
    fireEvent.change(inputById(`${PREFIX}-id-2`), { target: { value: 'lint' } });
    fireEvent.change(inputById(`${PREFIX}-text-2`), { target: { value: 'x'.repeat(401) } });
    expect(
      within(row2).getByText(i18n.t('dag.acceptance.errors.textTooLong', { max: 400, count: 401 })),
    ).toBeTruthy();
    fireEvent.change(inputById(`${PREFIX}-text-2`), { target: { value: 'x'.repeat(400) } });
    expect(evaluateAcceptanceDraft(latest).resolution).toMatchObject({
      kind: 'ready',
      acceptance: { criteria: [{ id: 'all-unit-tests-pass' }, { id: 'lint' }] },
    });

    fireEvent.click(inputById(`${PREFIX}-baseline`));
    expect(latest.captureBaseline).toBe(true);
    fireEvent.click(screen.getByLabelText(i18n.t('dag.acceptance.removeAria', { index: 2 })));
    fireEvent.click(screen.getByLabelText(i18n.t('dag.acceptance.removeAria', { index: 1 })));
    expect(latest.captureBaseline).toBe(false);
    expect(inputById(`${PREFIX}-baseline`).disabled).toBe(true);
    expect(evaluateAcceptanceDraft(latest).resolution.kind).toBe('none');

    for (let i = 0; i < 12; i += 1) {
      fireEvent.click(screen.getByTestId(`${PREFIX}-add`));
    }
    expect(latest.rows).toHaveLength(12);
    expect(screen.getByTestId<HTMLButtonElement>(`${PREFIX}-add`).disabled).toBe(true);
    expect(screen.getByText(i18n.t('dag.acceptance.capReached', { max: 12 }))).toBeTruthy();
    expect(evaluateAcceptanceDraft(latest).resolution.kind).toBe('none');
  });
});

function makeRunView(overrides: Partial<DagRunView>): DagRunView {
  return {
    dagRunId: '44444444-4444-4444-8444-444444444444',
    workspaceId: '11111111-1111-4111-8111-111111111111',
    title: 'Criteria run',
    state: 'HUMAN_REVIEW',
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 4,
    maxTotalTurns: 12,
    committedSeenWatermark: 4,
    members: [],
    events: [],
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
    ...overrides,
  };
}

describe('DagRunAcceptanceLedger', () => {
  it('labels all four statuses with icon + text, explains a criteria hold, and renders nothing without criteria', () => {
    const longEvidence = `vitest: ${'case ok; '.repeat(40)}`;
    const { container, rerender } = render(
      <DagRunAcceptanceLedger
        run={makeRunView({
          terminalDisposition: 'HOLD_UNRESOLVED',
          acceptanceCriteria: [
            { id: 'tests-pass', text: 'Unit tests pass', status: 'MET', evidence: longEvidence },
            { id: 'lint-clean', text: 'Lint is clean', status: 'UNMET', evidence: '3 errors' },
            { id: 'docs', text: 'Docs updated', status: 'UNOBSERVED', evidence: null },
            { id: 'perf', text: 'No perf regression', status: 'PENDING', evidence: null },
          ],
        })}
      />,
    );

    const expectations = [
      ['tests-pass', 'MET'],
      ['lint-clean', 'UNMET'],
      ['docs', 'UNOBSERVED'],
      ['perf', 'PENDING'],
    ] as const;
    for (const [id, status] of expectations) {
      const row = screen.getByTestId(`dag-acceptance-criterion-${id}`);
      expect(row.getAttribute('data-status')).toBe(status);
      expect(within(row).getByText(i18n.t(`dag.acceptance.status.${status}`))).toBeTruthy();
      expect(row.querySelector('svg')).not.toBeNull();
    }

    expect(screen.getByTestId('dag-acceptance-held-reason').textContent).toBe(
      i18n.t('dag.acceptance.heldReason', { count: 3, total: 4 }),
    );
    expect(screen.getByText(i18n.t('dag.acceptance.notCheckedNote'))).toBeTruthy();
    expect(screen.getByText(i18n.t('dag.acceptance.summary', { met: 1, total: 4 }))).toBeTruthy();

    const passedRow = screen.getByTestId('dag-acceptance-criterion-tests-pass');
    const expand = within(passedRow).getByRole('button', { name: i18n.t('dag.acceptance.showMore') });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expand);
    expect(
      within(passedRow).getByRole('button', { name: i18n.t('dag.acceptance.showLess') }),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('dag-acceptance-criterion-lint-clean')).queryByRole('button'),
    ).toBeNull();

    rerender(
      <DagRunAcceptanceLedger
        run={makeRunView({
          state: 'SETTLED',
          terminalDisposition: 'DELIVERED',
          acceptanceCriteria: [{ id: 'tests-pass', text: 'Unit tests pass', status: 'MET', evidence: null }],
        })}
      />,
    );
    expect(screen.queryByTestId('dag-acceptance-held-reason')).toBeNull();

    rerender(<DagRunAcceptanceLedger run={makeRunView({ acceptanceCriteria: [] })} />);
    expect(container.innerHTML).toBe('');
  });
});
