import type { ReactElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FloatingComposer,
  type ComposerSelection,
  type FloatingComposerProps,
} from '../../src/renderer/components/center/FloatingComposer';
import {
  autoAssignAgentSlots,
  buildDefaultAgentSlots,
  computeRequiredVerifierQuorum,
  recommendModelForSlotRole,
  validateDagFileHazards,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';

function renderComposer(overrides: Partial<FloatingComposerProps> = {}): ReactElement {
  return (
    <div>
      <button type="button" data-testid="outside-target">
        outside
      </button>
      <FloatingComposer
        draftText=""
        activeWorkspaceName="heterarchy-page"
        approvalMode="approve_for_me"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        isSubmitting={false}
        mutationsLocked={false}
        onChangeDraftText={() => undefined}
        onCycleApprovalMode={() => undefined}
        onSelectProfile={() => undefined}
        onAttachSkill={() => undefined}
        onRemoveSkill={() => undefined}
        onRunSlashAction={() => undefined}
        onSubmitPrompt={() => Promise.resolve()}
        {...overrides}
      />
    </div>
  );
}

describe('FloatingComposer model, effect and Fast Mode controls', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class StubResizeObserver {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: StubResizeObserver,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Element.prototype.scrollIntoView !== 'function') {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  afterEach(() => {
    cleanup();
  });

  it('reports the selection on mount and on every change', async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn<(selection: ComposerSelection) => void>();
    render(renderComposer({ onSelectionChange }));

    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'high',
      fastMode: false,
    });

    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByLabelText('이펙트 Low 선택'));
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'low',
      fastMode: false,
    });

    await user.click(screen.getByTestId('fast-mode-toggle'));
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'low',
      fastMode: true,
    });

    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'AGY' }));
    await user.click(screen.getByRole('button', { name: 'Claude Opus 5.5 (AGY)' }));
    // Antigravity (AGY) models do not have Fast Mode, so fastMode is reported as false and toggle buttons are hidden
    expect(screen.queryByTestId('fast-mode-toggle')).toBeNull();
    expect(screen.queryByTestId('fast-mode-toggle-popover')).toBeNull();
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'agy/claude-opus-5-5',
      provider: 'agy',
      effect: 'high',
      fastMode: false,
    });

    // Native Claude Code tab selects native Claude Opus 5.5 under provider 'claude'
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'Claude' }));
    await user.click(screen.getByRole('button', { name: 'Claude Opus 5.5' }));
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'claude-opus-5-5',
      provider: 'claude',
      effect: 'high',
      fastMode: false,
    });
  });

  it('requires full-access delegation approval ONLY once via Codex "전체 액세스를 켤까요?" modal for GPT Ultra effect and renders fast speed animation only when Fast Mode is on', async () => {
    const user = userEvent.setup();
    const onDelegateFullAccess = vi.fn();
    const onSelectionChange = vi.fn<(selection: ComposerSelection) => void>();
    render(renderComposer({ onDelegateFullAccess, onSelectionChange }));

    // Verify composer execution mode bar exposes Chat and DAG only
    const modeBar = screen.getByTestId('composer-execution-mode-bar');
    expect(modeBar.textContent).toContain('일반 대화');
    expect(modeBar.textContent).toContain('DAG 모드');
    expect(screen.queryByTestId('execution-agent-count-selector')).toBeNull();

    // Switching to DAG mode reveals the bounded CLI role-turn selector.
    await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
    expect(screen.getByTestId('execution-agent-count-selector')).not.toBeNull();
    expect(screen.getByTestId('agent-count-topology-summary').textContent).toContain(
      'DAG 노드 · 에이전트 3명',
    );
    await user.click(screen.getByTestId('agent-count-option-5'));
    expect(screen.getByTestId('agent-count-topology-summary').textContent).toContain(
      'DAG 노드 · 에이전트 5명',
    );
    await user.click(screen.getByRole('button', { name: '일반 대화' }));
    expect(screen.queryByTestId('execution-agent-count-selector')).toBeNull();

    await user.click(screen.getByTestId('model-effect-trigger'));
    expect(screen.getByTestId('current-effect-label').textContent).toBe('High');

    // Fast Mode speed animation appears inside the slider fill bar when Fast Mode is toggled ON
    expect(screen.queryByTestId('fast-mode-speed-animation')).toBeNull();
    await user.click(screen.getByTestId('fast-mode-toggle-popover'));
    expect(screen.getByTestId('fast-mode-speed-animation')).not.toBeNull();
    await user.click(screen.getByTestId('fast-mode-toggle-popover'));
    expect(screen.queryByTestId('fast-mode-speed-animation')).toBeNull();

    // 1st Click Ultra -> opens Codex-benchmarked "전체 액세스를 켤까요?" modal without changing effect yet
    await user.click(screen.getByLabelText('이펙트 Ultra 선택'));
    const modal = screen.getByTestId('ultra-access-warning');
    expect(modal.textContent).toContain('전체 액세스를 켤까요?');
    expect(modal.textContent).toContain('파일 및 폴더');
    expect(modal.textContent).toContain('터미널 명령어');
    expect(modal.textContent).toContain('인터넷 및 연결된 앱');
    expect(modal.textContent).toContain('프롬프트 인젝션 같은 위험이 따릅니다');
    expect(screen.getByTestId('current-effect-label').textContent).toBe('High');
    expect(onDelegateFullAccess).not.toHaveBeenCalled();

    // Click 취소 (Cancel) -> closes warning and stays on High
    await user.click(screen.getByTestId('ultra-access-reject-btn'));
    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(screen.getByTestId('current-effect-label').textContent).toBe('High');

    // Click Ultra chip -> opens modal again -> Click 확인 (Confirm)
    await user.click(screen.getByRole('button', { name: 'ultra' }));
    expect(screen.getByTestId('ultra-access-warning')).not.toBeNull();
    await user.click(screen.getByTestId('ultra-access-approve-btn'));

    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(onDelegateFullAccess).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('current-effect-label').textContent).toContain('Ultra');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-ultra')).toBe('true');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-ultra')).toBe('true');
    expect(screen.getByTestId('ultra-active-status-banner').textContent).toContain(
      'ULTRA 과추론 가동 중',
    );
    expect(screen.getByTestId('ultra-active-status-banner').textContent).not.toContain('하이스피드');
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'ultra',
      fastMode: false,
    });

    // Switch back to High and then select Ultra again -> switches IMMEDIATELY with zero second warning modal
    await user.click(screen.getByLabelText('이펙트 High 선택'));
    expect(screen.getByTestId('current-effect-label').textContent).toBe('High');
    expect(screen.queryByTestId('ultra-active-status-banner')).toBeNull();

    await user.click(screen.getByLabelText('이펙트 Ultra 선택'));
    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(screen.getByTestId('current-effect-label').textContent).toContain('Ultra');
    expect(screen.getByTestId('ultra-active-status-banner').textContent).toContain(
      'ULTRA 과추론 가동 중',
    );
    expect(onDelegateFullAccess).toHaveBeenCalledTimes(1);

    // Switching to another GPT model and selecting Ultra also requires no repeat confirmation
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'GPT-6.2 Sol' }));
    expect(screen.getByTestId('current-effect-label').textContent).toBe('xhigh');

    await user.click(screen.getByLabelText('이펙트 Ultra 선택'));
    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(screen.getByTestId('current-effect-label').textContent).toContain('Ultra');
    expect(onDelegateFullAccess).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6.2-sol',
      provider: 'codex',
      effect: 'ultra',
      fastMode: false,
    });
  });

  it('resets Fast Mode automatically when switching to another model or clicking the reset button', async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn<(selection: ComposerSelection) => void>();
    render(renderComposer({ onSelectionChange }));

    // 1. Turn on Fast Mode on GPT-6.2 Astra
    const pill = screen.getByTestId('fast-mode-toggle');
    await user.click(pill);
    expect(pill.getAttribute('aria-pressed')).toBe('true');

    // 2. Switch to another model (GPT-6.2 Sol) -> Fast Mode resets to false
    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'GPT-6.2 Sol' }));

    expect(screen.getByTestId('fast-mode-toggle').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('fast-mode-toggle-popover').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('fast-mode-speed-animation')).toBeNull();
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6.2-sol',
      provider: 'codex',
      effect: 'xhigh',
      fastMode: false,
    });

    // 3. Turn on Fast Mode and change effect to low, then click reset button -> both effect and Fast Mode reset
    await user.click(screen.getByTestId('fast-mode-toggle-popover'));
    await user.click(screen.getByLabelText('이펙트 Low 선택'));
    expect(screen.getByTestId('fast-mode-toggle').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('current-effect-label').textContent).toBe('Low');

    await user.click(screen.getByTestId('reset-model-effect-button'));
    expect(screen.getByTestId('current-effect-label').textContent).toBe('xhigh');
    expect(screen.getByTestId('fast-mode-toggle').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('fast-mode-toggle-popover').getAttribute('aria-pressed')).toBe('false');
  });

  it('validates Heterarchy DAG WAW/RAW/WAR/Cycle hazards, computes DAG verifier quorum, and embeds excluded models into DAG harness prompts', () => {
    const slots = buildDefaultAgentSlots(6, 'gpt-6.2-astra', 'ultra', ['gpt-6.2-astra']);
    expect(slots).toHaveLength(6);
    // Excluded model 'gpt-6.2-astra' is skipped across all 6 slots
    expect(slots.every((s) => s.modelId !== 'gpt-6.2-astra')).toBe(true);
    expect(slots[0]?.role).toBe('COORDINATOR');
    const workers = slots.filter((s) => s.role === 'WORKER');
    const verifiers = slots.filter((s) => s.role === 'VERIFIER');
    expect(verifiers.length).toBeGreaterThanOrEqual(computeRequiredVerifierQuorum(workers.length));

    // Clean ordered + disjoint DAG passes hazard checks
    const cleanDag = validateDagFileHazards([
      { id: 'n1', dependencies: [], readFiles: ['src/a.ts'], writeFiles: ['src/out1.ts'] },
      { id: 'n2', dependencies: [], readFiles: ['src/b.ts'], writeFiles: ['src/out2.ts'] },
      { id: 'n3', dependencies: ['n1', 'n2'], readFiles: ['src/out1.ts', 'src/out2.ts'], writeFiles: ['src/final.ts'] },
    ]);
    expect(cleanDag.valid).toBe(true);
    expect(cleanDag.waves).toEqual([['n1', 'n2'], ['n3']]);

    // Unordered WAW + RAW + cycle are caught
    const hazardousDag = validateDagFileHazards([
      { id: 'a', dependencies: [], readFiles: [], writeFiles: ['src/shared.ts'] },
      { id: 'b', dependencies: [], readFiles: ['src/shared.ts'], writeFiles: ['src/shared.ts'] },
    ]);
    expect(hazardousDag.valid).toBe(false);
    expect(hazardousDag.hazards.map((h) => h.kind)).toContain('WAW');
    expect(hazardousDag.hazards.map((h) => h.kind)).toContain('RAW');

    const cycleDag = validateDagFileHazards([
      { id: 'c1', dependencies: ['c2'], readFiles: [], writeFiles: ['src/c1.ts'] },
      { id: 'c2', dependencies: ['c1'], readFiles: [], writeFiles: ['src/c2.ts'] },
    ]);
    expect(cycleDag.valid).toBe(false);
    expect(cycleDag.hazards.map((h) => h.kind)).toContain('CYCLE');

    // Rust-aligned isSafeRepoRelativePath edge cases: empty segments, '.', control chars, backslashes, case-variant '.GIT'
    const unsafePathsDag = validateDagFileHazards([
      {
        id: 'u1',
        dependencies: [],
        readFiles: ['src//double.ts', './dot.ts', 'src/\u0000null.ts'],
        writeFiles: ['src\\win.ts', 'sub/.GIT/config', 'C:/abs.ts'],
      },
    ]);
    expect(unsafePathsDag.valid).toBe(false);
    expect(unsafePathsDag.hazards.filter((h) => h.kind === 'UNSAFE_PATH')).toHaveLength(6);
  });

it('auto-selects role-matched models in DAG and presents Coordinator-only ModelEffectPicker in DAG auto mode', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    // Click DAG mode -> activates DAG topological wave surface & burst animation
    await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
    const dagBar = screen.getByTestId('composer-agent-slots-bar');
    expect(dagBar.getAttribute('data-mode-motion')).toBe('dag');
    expect(dagBar.className).toContain('dag-mode-wave-surface');
    expect(dagBar.querySelector('.dag-flow-icon')?.getAttribute('data-burst')).toBe('true');

    // Select 4 agents (1 Coordinator, 2 Workers, 1 Verifier) and toggle Coordinator-only auto-select
    await user.click(screen.getByTestId('agent-count-option-4'));
    await user.click(screen.getByTestId('composer-slots-auto-select-btn'));
    // In DAG mode auto-select, renders ONLY the sleek Coordinator ModelEffectPicker card without #02..#04 signature rows
    const dagCoordCard = screen.getByTestId('composer-dag-coordinator-card');
    expect(dagCoordCard.textContent).toContain('Coordinator 모델을 선택해주세요');
    expect(dagCoordCard.textContent).toContain('최대 4명 범위에서');
    expect(screen.getByTestId('dag-coordinator-model-effect-trigger').textContent).toContain(
      'GPT-6.2 Astra · High',
    );
    expect(screen.queryByTestId('composer-agent-slot-1')).toBeNull();
    expect(screen.queryByTestId('composer-agent-slot-2')).toBeNull();
    expect(screen.queryByTestId('composer-agent-slot-3')).toBeNull();
    expect(screen.queryByTestId('composer-agent-slot-4')).toBeNull();
    expect(screen.queryByTestId('model-effect-trigger')).toBeNull();

    // Coordinator ModelEffectPicker updates Coordinator model/effect while keeping DAG auto mode active
    await user.click(screen.getByTestId('dag-coordinator-model-effect-trigger'));
    await user.click(screen.getByTestId('dag-coordinator-open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'AGY' }));
    await user.click(screen.getByRole('button', { name: /Gemini 4 Carbon/ }));
    await user.click(screen.getByRole('button', { name: '이펙트 Medium 선택' }));
    expect(screen.getByTestId('dag-coordinator-model-effect-trigger').textContent).toContain(
      'Gemini 4 Carbon · Medium',
    );
    await user.click(screen.getByTestId('dag-coordinator-model-effect-trigger'));
    expect(screen.queryByTestId('composer-agent-slot-2')).toBeNull();

    // One-click "개별 슬롯 직접 지정" switches back to manual per-slot controls
    await user.click(screen.getByTestId('composer-slots-auto-select-btn'));
    expect(screen.queryByTestId('composer-dag-coordinator-card')).toBeNull();
    expect(screen.getByTestId<HTMLSelectElement>('composer-slot-model-1').value).toBe('gemini-4-carbon');
    expect(screen.getByTestId<HTMLSelectElement>('composer-slot-model-2').value).toBe('gpt-6-luna');
    await user.selectOptions(screen.getByTestId<HTMLSelectElement>('composer-slot-model-2'), 'gemini-4-carbon');
    expect(screen.getByTestId('composer-slot-auto-toggle-2').getAttribute('aria-pressed')).toBe('false');

    // Direct helper verification: autoAssignAgentSlots respects excluded models
    const autoAssigned = autoAssignAgentSlots(
      buildDefaultAgentSlots(4, 'gpt-6.2-astra', 'high'),
      ['gpt-6.2-sol', 'gpt-6.2-astra'],
    );
    expect(autoAssigned.every((s) => s.selectionMode === 'auto')).toBe(true);
    expect(autoAssigned.every((s) => s.modelId !== 'gpt-6.2-sol' && s.modelId !== 'gpt-6.2-astra')).toBe(
      true,
    );
    const coordRec = recommendModelForSlotRole('COORDINATOR', {
      excludedModelIds: ['gpt-6.2-astra'],
    });
    expect(coordRec.model.id).not.toBe('gpt-6.2-astra');
  });
});
