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
