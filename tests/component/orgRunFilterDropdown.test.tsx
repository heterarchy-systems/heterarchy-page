import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrgRunFilterDropdown } from '../../src/renderer/components/center/organization/OrgRunFilterDropdown';
import type {
  TeamActiveTaskSummary,
} from '../../src/renderer/components/center/organization/organizationViewContracts';
import {
  parseDagRunId,
} from '../../src/shared/ids';
import '../../src/renderer/i18n';
const COLLAB_SESSION_ID = 'collab-session-99';
const STANDALONE_DAG_ID = parseDagRunId('44444444-4444-4444-8444-444444444444');

function makeCollabRun(): TeamActiveTaskSummary {
  return {
    dagRunId: COLLAB_SESSION_ID,
    entryKind: 'collab_session',
    collabSessionId: COLLAB_SESSION_ID,
    title: '매크로 리서치 합동 리뷰',
    runState: 'ACTIVE',
    isLive: true,
    turnsUsed: 7,
    maxTurns: 24,
    completedMemberCount: 1,
    totalParticipatingCount: 3,
  };
}

function makeStandaloneRun(): TeamActiveTaskSummary {
  return {
    dagRunId: STANDALONE_DAG_ID,
    entryKind: 'dag_run',
    title: '단독 백테스트 파이프라인',
    runState: 'SETTLED',
    isLive: false,
    turnsUsed: 3,
    maxTurns: 12,
    completedMemberCount: 2,
    totalParticipatingCount: 2,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('OrgRunFilterDropdown and collaboration run hard-delete', () => {
  it('renders Collab badge vs standalone DAG run, stops propagation on inline delete, and confirms deletion', async () => {
    const user = userEvent.setup();
    const collabRun = makeCollabRun();
    const dagRun = makeStandaloneRun();
    const onSelectRunId = vi.fn();
    const onDeleteRun = vi.fn(() => Promise.resolve());

    render(
      <OrgRunFilterDropdown
        availableRuns={[collabRun, dagRun]}
        selectedRunId={collabRun.dagRunId}
        onSelectRunId={onSelectRunId}
        onDeleteRun={onDeleteRun}
      />,
    );

    const trigger = screen.getByTestId('org-collab-run-filter');
    expect(trigger.textContent).toContain('Collab');
    expect(trigger.textContent).toContain('매크로 리서치 합동 리뷰');

    await user.click(trigger);
    const menu = screen.getByTestId('org-collab-run-filter-menu');
    expect(within(menu).getByTestId(`org-collab-run-option-${COLLAB_SESSION_ID}`).textContent).toContain('Collab');
    expect(within(menu).getByTestId(`org-collab-run-option-${STANDALONE_DAG_ID}`).textContent).not.toContain('Collab');

    await user.click(within(menu).getByTestId(`org-collab-run-delete-${COLLAB_SESSION_ID}`));
    expect(onSelectRunId).not.toHaveBeenCalled();
    expect(onDeleteRun).not.toHaveBeenCalled();

    const confirmBtn = screen.getByTestId('org-collab-run-confirm-delete');
    await user.click(confirmBtn);
    await waitFor(() => {
      expect(onDeleteRun).toHaveBeenCalledTimes(1);
    });
    expect(onDeleteRun).toHaveBeenCalledWith(collabRun);
  });
});
