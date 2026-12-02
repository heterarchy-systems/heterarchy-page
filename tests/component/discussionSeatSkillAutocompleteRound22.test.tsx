import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionPersonaItem,
  DiscussionSessionResponse,
  SkillPackageItem,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/DiscussionRoom';
import type { WorkspaceSkillView } from '../../src/renderer/components/types/uiModels';
import { defaultDiscussionPersonaAssignmentsStore } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';

beforeEach(() => {
  defaultDiscussionPersonaAssignmentsStore.resetAll();
});

afterEach(() => {
  defaultDiscussionPersonaAssignmentsStore.resetAll();
  cleanup();
});

const SAMPLE_SKILLS: readonly WorkspaceSkillView[] = [
  {
    id: 'codebase-refactor-guardian',
    name: 'Refactor Guardian',
    description: '코드베이스 리팩토링 및 하네스 가디언',
    scope: 'workspace',
    relativePath: 'codebase-refactor-guardian/SKILL.md',
  },
  {
    id: 'codegraph-operator',
    name: 'CodeGraph Operator',
    description: '호출 그래프와 영향도 분석',
    scope: 'workspace',
    relativePath: 'codegraph-operator/SKILL.md',
  },
  {
    id: 'security-review',
    name: 'Security Review',
    description: '보안 취약점 점검',
    scope: 'workspace',
    relativePath: 'security-review/SKILL.md',
  },
  {
    id: 'source-check',
    name: 'Source Check',
    description: '출처 대조 및 1차 근거 확인',
    scope: 'workspace',
    relativePath: 'source-check/SKILL.md',
  },
];

const SAMPLE_PACKAGES: readonly SkillPackageItem[] = [
  {
    packageId: 'verify-pack',
    displayName: '검증 패키지',
    description: '보안 점검과 출처 확인 묶음',
    skillIds: ['security-review', 'source-check'],
    updatedAtMs: 1_796_000_000_000,
  },
];

const SAMPLE_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'neutral-mod',
    displayName: '기본 중립 중재자',
    description: '핵심 쟁점을 중립적으로 정리합니다.',
    roleScope: 'moderator',
    categories: ['공통'],
    instructions: 'Maintain neutrality.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1_796_000_000_000,
  },
];

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계',
      citationHarness: '인용 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        convergenceGate: false,
        shortLabel: 'A 초안',
        title: '참가자 A 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        convergenceGate: false,
        shortLabel: 'B 초안',
        title: '참가자 B 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        shortLabel: '최종 결론',
        title: '최종 종합 결론',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '방향 전환',
      instruction: '전환',
    },
  };
}

function makeSession(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  return {
    sessionId: 'disc-round22-autocomplete',
    requestId: req.requestId ?? 'req-r22-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 4,
    steps: makeHarness().initialSteps.map((s) => ({
      ...s,
      isSteering: false,
      status: 'pending',
    })),
    activeStep: {
      stepIndex: 0,
      role: 'a',
      model: req.models.a.id,
      label: 'A 초안',
      title: '참가자 A 초안',
      round: 1,
    },
    activeSteps: [],
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: 1_796_000_000_000,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
  };
}

describe('Round 22 per-seat & per-assistant $skill autocomplete, package expansion, and 진행 규약 retention', () => {
  it('supports $code autocomplete (keyboard & click), package expansion, removable chips, single focus ring, and keeps 진행 규약 intact', async () => {
    const user = userEvent.setup();
    const capturedRequests: CreateDiscussionSessionRequest[] = [];

    const mockClient: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) => {
        capturedRequests.push(req);
        return Promise.resolve(makeSession(req));
      }),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      listPersonas: vi.fn(() => Promise.resolve({ personas: SAMPLE_PERSONAS })),
    };

    render(
      <DiscussionRoom
        active={true}
        discussionClient={mockClient}
        discussionPersonas={SAMPLE_PERSONAS}
        skills={SAMPLE_SKILLS}
        skillPackages={SAMPLE_PACKAGES}
      />,
    );

    expect(await screen.findByRole('heading', { name: '새 토론 구성' })).toBeTruthy();

    // 1. Expand Moderator card -> verify 진행 규약 is intact & single focus ring on 개별 스킬 textarea
    await user.click(screen.getByTestId('discussion-seat-toggle-moderator'));
    expect(screen.getByTestId('discussion-moderator-prompt-selector')).toBeTruthy();
    expect(screen.getByText('진행 규약')).toBeTruthy();

    const modInput = screen.getByTestId<HTMLTextAreaElement>('discussion-seat-skills-moderator');
    expect(modInput.className).toContain('codex-single-focus-ring');
    expect(modInput.className).toContain('focus-visible:outline-none');

    // Type `$code` -> autocomplete opens showing codebase-refactor-guardian & codegraph-operator
    await user.type(modInput, '$code');
    const modPopover = screen.getByTestId('discussion-seat-skills-moderator-autocomplete');
    expect(modPopover.textContent).toContain('$codebase-refactor-guardian');
    expect(modPopover.textContent).toContain('$codegraph-operator');

    // Press ArrowDown -> Enter selects $codegraph-operator and removes partial `code`
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.queryByTestId('discussion-seat-skills-moderator-autocomplete')).toBeNull();
    expect(modInput.value).toBe('$codegraph-operator ');

    // Only ONE moderator chip container exists (no duplicate chip row) with exact `$codegraph-operator`
    const modChipRows = screen.getAllByTestId('discussion-setup-moderator-only-skills');
    expect(modChipRows).toHaveLength(1);
    expect(modChipRows[0]?.textContent).toContain('$codegraph-operator');
    expect(modChipRows[0]?.textContent).not.toContain('$code ');

    // 2. Expand Seat A -> test Tab selection + SkillPackageItem expansion + chip removal
    await user.click(screen.getByTestId('discussion-seat-toggle-a'));
    const seatAInput = screen.getByTestId<HTMLTextAreaElement>('discussion-seat-skills-a');
    await user.type(seatAInput, '$code');
    expect(screen.getByTestId('discussion-seat-skills-a-autocomplete')).toBeTruthy();

    // Press Tab to accept first match (`codebase-refactor-guardian`)
    await user.keyboard('{Tab}');
    expect(seatAInput.value).toBe('$codebase-refactor-guardian ');

    // Open picker via `+ 스킬 선택` button and select package `verify-pack` (`security-review`, `source-check`)
    await user.click(screen.getByTestId('discussion-seat-skills-a-picker-btn'));
    const seatAPopover = screen.getByTestId('discussion-seat-skills-a-autocomplete');
    await user.click(
      within(seatAPopover).getByTestId('discussion-seat-skills-a-autocomplete-pkg-verify-pack'),
    );
    expect(seatAInput.value).toContain('$codebase-refactor-guardian');
    expect(seatAInput.value).toContain('$security-review');
    expect(seatAInput.value).toContain('$source-check');

    // Remove `$source-check` via chip × button on Seat A
    const seatAChips = screen.getByTestId('discussion-seat-skills-a-chips');
    await user.click(within(seatAChips).getByRole('button', { name: 'source-check 스킬 제거' }));
    expect(seatAInput.value).not.toContain('source-check');

    // 3. Enable 1 assistant on Seat A -> type `$sour` in 조수 스킬 & click `$source-check`
    const countGroupA = screen.getByTestId('discussion-seat-assistant-count-a');
    await user.click(within(countGroupA).getByRole('button', { name: '1명' }));
    const asstInput = screen.getByTestId<HTMLTextAreaElement>('discussion-seat-assistant-skills-a');
    await user.type(asstInput, '$sour');
    const asstPopover = screen.getByTestId('discussion-seat-assistant-skills-a-autocomplete');
    await user.click(
      within(asstPopover).getByTestId(
        'discussion-seat-assistant-skills-a-autocomplete-skill-source-check',
      ),
    );
    expect(asstInput.value).toBe('$source-check ');

    // Test Escape closes popover cleanly
    await user.type(asstInput, '$code');
    expect(screen.getByTestId('discussion-seat-assistant-skills-a-autocomplete')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('discussion-seat-assistant-skills-a-autocomplete')).toBeNull();
    // Clean up partial `$code` typed for Escape test via chip × button
    const asstChips = screen.getByTestId('discussion-seat-assistant-skills-a-chips');
    await user.click(within(asstChips).getByRole('button', { name: 'code 스킬 제거' }));

    // 4. Submit discussion and confirm isolated wire skills (no partial tokens leaked!)
    await user.type(screen.getByLabelText('공통 목표'), '스킬 자동완성 격리 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(capturedRequests).toHaveLength(1);
    });

    const req = capturedRequests[0];
    const moderator = req?.participants?.find((p) => p.participantId === 'moderator');
    const seat1 = req?.participants?.find((p) => p.participantId === 'seat-1');

    expect(moderator?.attachedSkills).toEqual(['codegraph-operator']);
    expect(seat1?.attachedSkills).toEqual(['codebase-refactor-guardian', 'security-review']);
    expect(seat1?.assistant?.attachedSkills).toEqual(['source-check']);
    expect(req?.models.a.assistant?.attachedSkills).toEqual(['source-check']);
  });
});
