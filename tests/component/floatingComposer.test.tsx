import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FloatingComposer,
  type ComposerSelection,
  type FloatingComposerProps,
} from '../../src/renderer/components/center/FloatingComposer';
import { DiscussionEffectCallout } from '../../src/renderer/components/center/ModelEffectVisuals';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import {
  EXECUTION_AGENT_COUNT_OPTIONS,
  autoAssignAgentSlots,
  buildDefaultAgentSlots,
  computeRequiredVerifierQuorum,
  recommendModelForSlotRole,
  validateDagFileHazards,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import {
  decodeModelCatalogResponse,
  requireLoadedModelCatalog,
  hydrateModelCatalog,
} from '../../src/renderer/config/modelCatalog';

function renderComposer(overrides: Partial<FloatingComposerProps> = {}): ReactElement {
  return (
    <div>
      <button type="button" data-testid="outside-target">
        outside
      </button>
      <FloatingComposer
        draftText=""
        activeWorkspaceName="heterarchy-page"
        worktreeIsolated
        approvalMode="approve_for_me"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        selectedProfileId={null}
        isSubmitting={false}
        mutationsLocked={false}
        onChangeDraftText={() => undefined}
        onToggleWorktree={() => undefined}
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

  it('toggles Fast Mode uncontrolled and reports each change', async () => {
    const user = userEvent.setup();
    const onToggleFastMode = vi.fn();
    render(renderComposer({ onToggleFastMode }));

    const pill = screen.getByTestId('fast-mode-toggle');
    expect(pill.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('electric-diagonal-strike')).not.toBeNull();
    expect(screen.getByTestId('electric-diagonal-branch')).not.toBeNull();
    expect(screen.getByTestId('electric-impact-flash')).not.toBeNull();

    await user.click(pill);
    expect(pill.getAttribute('aria-pressed')).toBe('true');
    expect(pill.querySelector('svg')?.getAttribute('data-burst')).toBe('true');
    expect(pill.querySelector('svg')?.getAttribute('data-active')).toBe('true');
    expect(onToggleFastMode).toHaveBeenLastCalledWith(true);

    await user.click(pill);
    expect(pill.getAttribute('aria-pressed')).toBe('false');
    expect(onToggleFastMode).toHaveBeenLastCalledWith(false);
  });

  it('keeps the pill and the popover header bolt in sync', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    await user.click(screen.getByTestId('model-effect-trigger'));
    const headerBolt = screen.getByTestId('fast-mode-toggle-popover');
    await user.click(headerBolt);

    expect(headerBolt.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('fast-mode-toggle').getAttribute('aria-pressed')).toBe('true');
  });

  it('respects the controlled fastMode prop', async () => {
    const user = userEvent.setup();
    const onToggleFastMode = vi.fn();
    render(renderComposer({ fastMode: false, onToggleFastMode }));

    const pill = screen.getByTestId('fast-mode-toggle');
    await user.click(pill);
    expect(onToggleFastMode).toHaveBeenCalledWith(true);
    expect(pill.getAttribute('aria-pressed')).toBe('false');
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

  it('loads Codex, AGY, and Claude Code model catalog from reactive SSOT store and validates custom wire catalogs', () => {
    const snapshot = requireLoadedModelCatalog();
    const models = snapshot.models;
    expect(snapshot.defaultModel.id).toBe('gpt-6.2-astra');
    expect(models).toHaveLength(19);
    expect(models.filter((m) => m.provider === 'codex').map((m) => m.id)).toEqual([
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.3-astra',
      'gpt-6.1-terra',
      'gpt-6.1-sol',
      'gpt-6-astra',
      'gpt-6-luna',
    ]);
    expect(models.filter((m) => m.provider === 'agy').map((m) => m.id)).toEqual([
      'agy/claude-opus-5-5',
      'agy/claude-sonnet-5-5',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-helium',
    ]);
    expect(models.filter((m) => m.provider === 'claude').map((m) => m.id)).toEqual([
      'claude-fable-5-2',
      'claude-opus-5-6',
      'claude-opus-5-5',
      'claude-sonnet-5-6',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ]);

    // The 2026.12.2 catalog predates the change to provider-specific Max.
    const legacyMax = snapshot.catalogVersion === '2026.12.2';
    const astra = models.find((m) => m.id === 'gpt-6.3-astra');
    expect(astra?.effects).toEqual(['low', 'medium', 'high', 'xhigh', ...(legacyMax ? ['max'] : []), 'ultra']);
    const luna = models.find((m) => m.id === 'gpt-6-luna');
    expect(luna?.effects).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(luna?.effects).not.toContain('ultra');
    const terra = models.find((m) => m.id === 'gpt-6.1-terra');
    expect(terra?.effects).toContain('max');
    expect(terra?.effects).toContain('ultra');

    // Gemini 4 Hydrogen, Gemini 4 Neon, and Gemini Helium support up to 'extra' (no 'ultra' or 'xhigh')
    const hydrogen = models.find((m) => m.id === 'gemini-4-hydrogen');
    const neon = models.find((m) => m.id === 'gemini-4-neon');
    const helium = models.find((m) => m.id === 'gemini-helium');
    expect(hydrogen?.provider).toBe('agy');
    expect(hydrogen?.supportsFastMode).toBe(false);
    expect(hydrogen?.effects).toEqual(['low', 'medium', 'high', 'extra']);
    expect(neon?.provider).toBe('agy');
    expect(neon?.supportsFastMode).toBe(false);
    expect(neon?.effects).toEqual(['low', 'medium', 'high', 'extra']);
    expect(helium?.provider).toBe('agy');
    expect(helium?.supportsFastMode).toBe(false);
    expect(helium?.effects).toEqual(['low', 'medium', 'high', 'extra']);
    expect(helium?.defaultEffect).toBe('extra');

    // Claude models in AGY max out at 'high' and 4.6 models are removed; 5.6 models expose all 5 native effects
    const opus56 = models.find((m) => m.id === 'claude-opus-5-6');
    const sonnet56 = models.find((m) => m.id === 'claude-sonnet-5-6');
    const opus55 = models.find((m) => m.id === 'claude-opus-5-5');
    const sonnet55 = models.find((m) => m.id === 'claude-sonnet-5-5');
    const agyOpus55 = models.find((m) => m.id === 'agy/claude-opus-5-5');
    const agySonnet55 = models.find((m) => m.id === 'agy/claude-sonnet-5-5');
    expect(opus56?.effects).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(sonnet56?.effects).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(opus55?.effects).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(sonnet55?.effects).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(agyOpus55?.effects).toEqual(['low', 'medium', 'high']);
    expect(agySonnet55?.effects).toEqual(['low', 'medium', 'high']);
    expect(models.some((m) => m.id === 'claude-4.6-opus')).toBe(false);
    expect(models.some((m) => m.id === 'claude-4.6-sonnet-medium')).toBe(false);

    const customConfig = decodeModelCatalogResponse({
      schemaVersion: 1,
      catalogVersion: 'custom-1',
      defaultModelId: 'custom-agy-1',
      defaultDiscussionAssistantModelId: 'custom-agy-1',
      discussionAssistantModelIds: ['custom-agy-1'],
      discussionSeatDefaults: {
        a: 'custom-agy-1',
        moderator: 'custom-agy-1',
        b: 'custom-agy-1',
      },
      effectTitles: { low: 'Low', turbo: 'Turbo' },
      effectRunnerEfforts: { low: 'low', turbo: 'xhigh' },
      models: [
        {
          id: 'custom-agy-1',
          provider: 'agy',
          displayName: 'Custom AGY 1',
          supportsFastMode: false,
          strengthLabel: 'Custom',
          effects: ['low', 'turbo'],
          defaultEffect: 'turbo',
          roleAffinity: { COORDINATOR: 90, LEADER_CANDIDATE: 85, WORKER: 80, VERIFIER: 80 },
          recommendedEffects: {
            COORDINATOR: 'turbo',
            LEADER_CANDIDATE: 'turbo',
            WORKER: 'low',
            VERIFIER: 'turbo',
          },
        },
      ],
    });
    const customSnapshot = hydrateModelCatalog(customConfig);
    expect(customSnapshot.defaultModelId).toBe('custom-agy-1');
    expect(customSnapshot.defaultModel.displayName).toBe('Custom AGY 1');
    expect(customSnapshot.defaultModel.supportsFastMode).toBe(false);
    expect(customSnapshot.effectTitles['turbo']).toBe('Turbo');
    expect(customSnapshot.effectRunnerEfforts['turbo']).toBe('xhigh');

    expect(() =>
      decodeModelCatalogResponse({
        schemaVersion: 1,
        catalogVersion: 'broken-1',
        defaultModelId: 'broken-model',
        defaultDiscussionAssistantModelId: 'broken-model',
        discussionAssistantModelIds: ['broken-model'],
        discussionSeatDefaults: {
          a: 'broken-model',
          moderator: 'broken-model',
          b: 'broken-model',
        },
        effectTitles: { low: 'Low' },
        effectRunnerEfforts: { low: 'low' },
        models: [
          {
            id: 'broken-model',
            provider: 'codex',
            displayName: 'Broken',
            supportsFastMode: true,
            strengthLabel: 'Broken',
            effects: ['low'],
            defaultEffect: 'nonexistent',
            roleAffinity: { COORDINATOR: 70, LEADER_CANDIDATE: 70, WORKER: 70, VERIFIER: 70 },
            recommendedEffects: {
              COORDINATOR: 'low',
              LEADER_CANDIDATE: 'low',
              WORKER: 'low',
              VERIFIER: 'low',
            },
          },
        ],
      }),
    ).toThrow(/defaultEffect/);
  });

  it('lists active AGY & Claude 5.6 models, renders Quantum Extra on Hydrogen/Neon, and Helium Spectral Extra on Gemini Helium', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'AGY' }));

    const list = screen.getByTestId('model-picker-list-view');
    for (const name of [
      'Claude Opus 5.5',
      'Claude Sonnet 5.5',
      'Gemini 4 Hydrogen',
      'Gemini 4 Neon',
      'Gemini 4 Carbon',
      'Gemini Helium',
    ]) {
      expect(list.textContent).toContain(name);
    }
    expect(list.textContent).not.toContain('Gemini 4 Argon');
    expect(list.textContent).not.toContain('Gemini 3.8 Flash');
    expect(list.textContent).not.toContain('Claude 4.6 Opus');
    expect(list.textContent).not.toContain('Claude 4.6 Medium');

    // Select Gemini 4 Neon -> defaults to Extra High with quantum variant and no Fast Mode button
    await user.click(screen.getByRole('button', { name: 'Gemini 4 Neon' }));
    expect(screen.queryByTestId('fast-mode-toggle')).toBeNull();
    expect(screen.queryByTestId('fast-mode-toggle-popover')).toBeNull();
    expect(screen.getByTestId('current-effect-label').textContent).toContain('Extra High');
    expect(screen.getByTestId('model-effect-trigger').getAttribute('data-extra')).toBe('true');
    expect(screen.getByTestId('model-effect-trigger').getAttribute('data-extra-variant')).toBe('quantum');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-extra')).toBe('true');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-extra-variant')).toBe('quantum');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-extra')).toBe('true');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-extra-variant')).toBe('quantum');
    expect(screen.getByTestId('extra-quantum-wave-animation').getAttribute('data-extra-variant')).toBe('quantum');
    const quantumBanner = screen.getByTestId('extra-active-status-banner');
    expect(quantumBanner.getAttribute('data-extra-variant')).toBe('quantum');
    expect(quantumBanner.textContent).toContain('EXTRA HIGH 심층 추론 가동 중');
    expect(quantumBanner.textContent).toContain('Quantum Deep Synthesis');

    // Select Gemini Helium -> defaults to Extra High with Helium Spectral signature theme
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'AGY' }));
    await user.click(screen.getByRole('button', { name: 'Gemini Helium' }));
    expect(screen.getByTestId('model-effect-trigger').getAttribute('data-extra')).toBe('true');
    expect(screen.getByTestId('model-effect-trigger').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('model-effect-popover').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('current-effect-label').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('open-model-picker-list').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-extra')).toBe('true');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-extra')).toBe('true');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('effect-slider-thumb').getAttribute('data-extra-variant')).toBe('helium');
    expect(screen.getByTestId('extra-quantum-wave-animation').getAttribute('data-extra-variant')).toBe('helium');
    const heliumBanner = screen.getByTestId('extra-active-status-banner');
    expect(heliumBanner.getAttribute('data-extra-variant')).toBe('helium');
    expect(heliumBanner.textContent).toContain('Helium Spectral Synthesis');

    // Verify Claude Opus 5.6 and Claude Sonnet 5.6 expose all 5 effect chips (low, medium, high, xhigh, max)
    for (const claudeName of ['Claude Opus 5.6', 'Claude Sonnet 5.6']) {
      await user.click(screen.getByTestId('open-model-picker-list'));
      await user.click(screen.getByRole('button', { name: 'Claude' }));
      await user.click(screen.getByRole('button', { name: claudeName }));
      for (const chip of ['low', 'medium', 'high', 'xhigh', 'max']) {
        expect(screen.getByRole('button', { name: chip })).toBeTruthy();
      }
    }
  });

  it('glides a single effect slider thumb when another effect is chosen', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    await user.click(screen.getByTestId('model-effect-trigger'));
    expect(screen.getAllByTestId('effect-slider-thumb')).toHaveLength(1);
    const thumb = screen.getByTestId('effect-slider-thumb');
    const leftBefore = thumb.style.left;
    expect(leftBefore.length).toBeGreaterThan(0);

    await user.click(screen.getByLabelText('이펙트 Low 선택'));
    expect(screen.getAllByTestId('effect-slider-thumb')).toHaveLength(1);
    const leftAfterStep = screen.getByTestId('effect-slider-thumb').style.left;
    expect(leftAfterStep).not.toBe(leftBefore);

    await user.click(screen.getByRole('button', { name: 'xhigh' }));
    expect(screen.getByTestId('effect-slider-thumb').style.left).not.toBe(leftAfterStep);
    expect(screen.getByTestId('current-effect-label').textContent).toBe('xhigh');
  });

  it('closes the model popover on outside pointerdown but not inside', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    await user.click(screen.getByTestId('model-effect-trigger'));
    expect(screen.queryByTestId('model-effect-popover')).not.toBeNull();

    fireEvent.pointerDown(screen.getByTestId('effect-slider-view'));
    expect(screen.queryByTestId('model-effect-popover')).not.toBeNull();

    fireEvent.pointerDown(screen.getByTestId('outside-target'));
    expect(screen.queryByTestId('model-effect-popover')).toBeNull();
  });

  it('closes the model popover with Escape', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    await user.click(screen.getByTestId('model-effect-trigger'));
    expect(screen.queryByTestId('model-effect-popover')).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('model-effect-popover')).toBeNull();
  });

  it('closes the manual skills popover on outside pointerdown and Escape', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    const toggle = screen.getByLabelText('스킬과 액션 열기');
    await user.click(toggle);
    expect(screen.queryByTestId('unified-skill-popover')).not.toBeNull();

    fireEvent.pointerDown(screen.getByTestId('outside-target'));
    expect(screen.queryByTestId('unified-skill-popover')).toBeNull();

    await user.click(toggle);
    expect(screen.queryByTestId('unified-skill-popover')).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('unified-skill-popover')).toBeNull();
  });

  it('widens model-effect-popover, prevents slider thumb right-edge clipping at ultra, and wraps ultra banner cleanly', async () => {
    const user = userEvent.setup();
    render(renderComposer());

    await user.click(screen.getByTestId('model-effect-trigger'));
    expect(screen.getByTestId('model-effect-popover')).toBeTruthy();

    // Approve ultra and verify status banner and slider geometry contract
    await user.click(screen.getByLabelText('이펙트 Ultra 선택'));
    await user.click(screen.getByTestId('ultra-access-approve-btn'));

    const thumb = screen.getByTestId('effect-slider-thumb');
    const fill = screen.getByTestId('effect-slider-fill');
    expect(thumb.className).toContain('w-7');
    expect(thumb.style.left).toBe('calc(18px + 1 * (100% - 36px))');
    expect(fill.style.width).toBe('calc(36px + 1 * (100% - 36px))');

    const banner = screen.getByTestId('ultra-active-status-banner');
    expect(banner.textContent).toContain('ULTRA 과추론 가동 중');
    expect(banner.textContent).not.toContain('하이스피드');
    expect(banner.textContent).toContain('Full Access 위임됨');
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
      'Forge DAG 노드 · 에이전트 3명',
    );
    await user.click(screen.getByTestId('agent-count-option-5'));
    expect(screen.getByTestId('agent-count-topology-summary').textContent).toContain(
      'Forge DAG 노드 · 에이전트 5명',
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
    const onToggleFastMode = vi.fn();
    const onSelectionChange = vi.fn<(selection: ComposerSelection) => void>();
    render(renderComposer({ onToggleFastMode, onSelectionChange }));

    // 1. Turn on Fast Mode on GPT-6.2 Astra
    const pill = screen.getByTestId('fast-mode-toggle');
    await user.click(pill);
    expect(pill.getAttribute('aria-pressed')).toBe('true');
    expect(onToggleFastMode).toHaveBeenLastCalledWith(true);

    // 2. Switch to another model (GPT-6.2 Sol) -> Fast Mode resets to false
    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'GPT-6.2 Sol' }));

    expect(screen.getByTestId('fast-mode-toggle').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('fast-mode-toggle-popover').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('fast-mode-speed-animation')).toBeNull();
    expect(onToggleFastMode).toHaveBeenLastCalledWith(false);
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
    expect(onToggleFastMode).toHaveBeenLastCalledWith(false);
  });

  it('unifies the Full access purple shield and one-time confirmation modal across both Codex and Antigravity without requiring Ultra mode', async () => {
    const user = userEvent.setup();
    const onDelegateFullAccess = vi.fn();
    const onCycleApprovalMode = vi.fn();

    // 1. Start on an Antigravity model (Claude Sonnet 5.5, effect: high — Ultra is OFF) with ask_for_approval
    const { rerender } = render(
      renderComposer({
        approvalMode: 'ask_for_approval',
        onCycleApprovalMode,
        onDelegateFullAccess,
      }),
    );

    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'AGY' }));
    await user.click(screen.getByRole('button', { name: 'Claude Sonnet 5.5 (AGY)' }));

    const shieldBtn = screen.getByTestId('approval-mode-button');
    expect(shieldBtn.getAttribute('data-full-access')).toBe('false');
    expect(shieldBtn.getAttribute('data-ultra')).toBe('false');

    // 2. Clicking the shield button from ask_for_approval opens the one-time "전체 액세스를 켤까요?" confirmation modal even for AGY
    await user.click(shieldBtn);
    const modal = screen.getByTestId('ultra-access-warning');
    expect(modal.textContent).toContain('전체 액세스를 켤까요?');
    expect(modal.textContent).toContain('전체 액세스 (AGY)');
    expect(onDelegateFullAccess).not.toHaveBeenCalled();

    // 3. Approving the modal delegates Full access and lights up the unified purple shield with Ultra still OFF
    await user.click(screen.getByTestId('ultra-access-approve-btn'));
    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(onDelegateFullAccess).toHaveBeenCalledTimes(1);

    rerender(
      renderComposer({
        approvalMode: 'full_access',
        onCycleApprovalMode,
        onDelegateFullAccess,
      }),
    );
    const activeShield = screen.getByTestId('approval-mode-button');
    expect(activeShield.getAttribute('data-full-access')).toBe('true');
    expect(activeShield.getAttribute('data-ultra')).toBe('false');
    expect(activeShield.textContent).toContain('전체 액세스');
  });

  it('replaces raw Forge Lease/DAG UUID & BLAKE3 fieldsets with 1..12 Per-Agent Slot Configurator, Codex/AGY separated excluded model filter, and Heterarchy DAG harness badges', async () => {
    const user = userEvent.setup();
    const onChangeExcludedModelIds = vi.fn();
    const onChangeAgentSlots = vi.fn();

    const { container } = render(
      renderComposer({
        executionMode: 'dag',
        dagAgentCount: 4,
        onChangeExcludedModelIds,
        onChangeAgentSlots,
      }),
    );

    // Raw Forge Lease / DAG Node UUID & BLAKE3 inputs are completely removed
    expect(container.textContent).not.toContain('읽기 전용 Forge 실행 권한');
    expect(container.textContent).not.toContain('Forge Writer Lease ID');
    expect(container.textContent).not.toContain('Workspace 참여자 ID');
    expect(container.textContent).not.toContain('실행 중인 Forge DAG 노드');
    expect(container.textContent).not.toContain('쓰기 매니페스트 BLAKE3');
    expect(container.textContent).not.toContain('oh-my-hermes');

    // 1..12 agent count options are rendered
    expect(EXECUTION_AGENT_COUNT_OPTIONS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(screen.getByTestId('agent-count-option-1')).not.toBeNull();
    expect(screen.getByTestId('agent-count-option-12')).not.toBeNull();

    // Heterarchy DAG hazard badge and 4 slot rows are rendered
    expect(screen.getByTestId('composer-dag-hazard-badge').textContent).toContain(
      'Heterarchy DAG · WAW/RAW/WAR 무충돌',
    );
    expect(screen.getByTestId('composer-agent-slot-1')).not.toBeNull();
    expect(screen.getByTestId('composer-agent-slot-4')).not.toBeNull();

    // Change Slot #2 model to Gemini 4 Hydrogen -> capability-validated effects clamp to Hydrogen's effects
    const slot2ModelSelect = screen.getByTestId<HTMLSelectElement>('composer-slot-model-2');
    await user.selectOptions(slot2ModelSelect, 'gemini-4-hydrogen');
    const slot2EffectSelect = screen.getByTestId<HTMLSelectElement>('composer-slot-effect-2');
    const slot2Effects = Array.from(slot2EffectSelect.options).map((o) => o.value);
    expect(slot2Effects).toEqual(['low', 'medium', 'high', 'extra']);

    // Open Excluded Models panel -> Codex and AGY lists are separated cleanly
    await user.click(screen.getByTestId('composer-excluded-models-toggle'));
    const codexGroup = screen.getByTestId('composer-excluded-models-group-codex');
    const agyGroup = screen.getByTestId('composer-excluded-models-group-agy');
    expect(codexGroup.textContent).toContain('Codex');
    expect(codexGroup.textContent).toContain('GPT-6.2 Astra');
    expect(codexGroup.textContent).not.toContain('Gemini 4 Hydrogen');
    expect(agyGroup.textContent).toContain('AGY');
    expect(agyGroup.textContent).toContain('Gemini 4 Hydrogen');
    expect(agyGroup.textContent).not.toContain('GPT-6.2 Astra');

    // Exclude GPT-6.2 Astra -> Slot #1 auto-reassigns to an allowed model
    await user.click(screen.getByTestId('composer-exclude-model-gpt-6.2-astra'));
    expect(onChangeExcludedModelIds).toHaveBeenLastCalledWith(['gpt-6.2-astra']);
    expect(screen.getByTestId<HTMLSelectElement>('composer-slot-model-1').value).not.toBe(
      'gpt-6.2-astra',
    );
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

  it('keeps Studio empty states free of duplicate setup cards and aligns DAG stage dots, unified node zoom, vertical resize, and wide layout', async () => {
    const user = userEvent.setup();

    const { container: emptyDagContainer } = render(
      <DagStudioCanvasView
        dagState={{ kind: 'none' }}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={null}
        stream={null}
        onSelectDagRun={() => undefined}
        onSelectNode={() => undefined}
        onBackToConversation={() => undefined}
      />,
    );

    expect(screen.queryByTestId('dag-studio-agent-config-bar')).toBeNull();
    expect(emptyDagContainer.querySelector('.max-w-6xl')).toBeNull();
    expect(emptyDagContainer.querySelector('.max-w-none')).not.toBeNull();

    cleanup();

    // Render 3-Stage DAG pipeline and verify exact column-centered dot alignment, unified node+SVG zoom, and vertical resize
    render(
      <DagStudioCanvasView
        dagState={{
          kind: 'found',
          goalId: 'goal-align-1',
          dagRevision: 1,
          headRevision: 1,
          nodes: [
            {
              nodeId: 'stage-1-coord',
              ordinal: 1,
              title: '@coordinator · 설계·조율',
              objective: 'Decompose task waves',
              acceptance: ['모델: gemini-4-carbon'],
              lifecycle: 'failed',
              lifecycleReason: null,
              status: 'failed',
              waitingOn: [],
              revision: 1,
              evidenceCount: 0,
              snapshotId: null,
            },
            {
              nodeId: 'stage-2-worker',
              ordinal: 2,
              title: '@worker-1 · 구현',
              objective: 'Implement slice',
              acceptance: ['모델: gemini-4-hydrogen'],
              lifecycle: 'failed',
              lifecycleReason: null,
              status: 'failed',
              waitingOn: ['stage-1-coord'],
              revision: 1,
              evidenceCount: 0,
              snapshotId: null,
            },
            {
              nodeId: 'stage-3-verifier',
              ordinal: 3,
              title: '@verifier-1 · 검증',
              objective: 'Verify gates',
              acceptance: ['모델: gpt-6.2-sol'],
              lifecycle: 'failed',
              lifecycleReason: null,
              status: 'failed',
              waitingOn: ['stage-2-worker'],
              revision: 1,
              evidenceCount: 0,
              snapshotId: null,
            },
          ],
          edges: [
            { upstream: 'stage-1-coord', downstream: 'stage-2-worker' },
            { upstream: 'stage-2-worker', downstream: 'stage-3-verifier' },
          ],
          lineage: [],
        }}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId="stage-1-coord"
        stream={null}
        onSelectDagRun={() => undefined}
        onSelectNode={() => undefined}
        onBackToConversation={() => undefined}
      />,
    );

    // 3 columns of 280px with 88px Bezier connectors => centers at 140, 508, 876; total width 1016
    expect(screen.getByTestId('dag-ribbon-dot-0').getAttribute('cx')).toBe('140');
    expect(screen.getByTestId('dag-ribbon-dot-1').getAttribute('cx')).toBe('508');
    expect(screen.getByTestId('dag-ribbon-dot-2').getAttribute('cx')).toBe('876');
    expect(screen.getByTestId('dag-studio-svg').getAttribute('viewBox')).toBe('0 0 1016 136');

    // Zoom scales the unified stage container (nodes + SVG together), not just the bottom bar
    const stageEl = screen.getByTestId('dag-canvas-stage');
    expect(stageEl.style.transform).toContain('scale(1)');
    await user.click(screen.getByTestId('dag-zoom-in-button'));
    expect(stageEl.getAttribute('data-zoom-percent')).toBe('115');
    expect(stageEl.style.transform).toContain('scale(1.15)');
    expect(stageEl.contains(screen.getByTestId('dag-studio-node-stage-1-coord'))).toBe(true);
    expect(stageEl.contains(screen.getByTestId('dag-studio-svg'))).toBe(true);

    // Vertical resize: quick expand toggle + drag handle + keyboard resize
    const viewport = screen.getByTestId('dag-zoom-viewport');
    expect(viewport.getAttribute('data-canvas-height')).toBe('276');
    await user.click(screen.getByTestId('dag-canvas-expand-toggle'));
    expect(viewport.getAttribute('data-canvas-height')).toBe('440');

    const handle = screen.getByTestId('dag-canvas-resize-handle');
    fireEvent.mouseDown(handle, { button: 0, clientY: 300 });
    fireEvent.mouseMove(window, { clientY: 410 });
    fireEvent.mouseUp(window);
    expect(viewport.getAttribute('data-canvas-height')).toBe('550');

    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(viewport.getAttribute('data-canvas-height')).toBe('522');
  });

it('shows the execution-flow example only in DAG mode and replays it on reentry', async () => {
  const user = userEvent.setup();
  const previewName = 'DAG 실행 흐름 예시';
  render(renderComposer());

  expect(screen.queryByRole('figure', { name: previewName })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
  const preview = screen.getByRole('figure', { name: previewName });
  expect(preview.textContent).toContain('병렬 작업');

  await user.click(screen.getByTestId('agent-count-option-4'));
  expect(screen.getByRole('figure', { name: previewName })).toBe(preview);

  await user.click(screen.getByRole('button', { name: '일반 대화' }));
  expect(screen.queryByRole('figure', { name: previewName })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
  expect(screen.getByRole('figure', { name: previewName })).not.toBe(preview);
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

  it('derives controlled composer state directly from rerendered props', () => {
    const { rerender } = render(
      renderComposer({
        executionMode: 'dag',
        dagAgentCount: 2,
      }),
    );

    expect(screen.getByTestId('composer-agent-slot-2')).not.toBeNull();
    expect(screen.queryByTestId('composer-agent-slot-3')).toBeNull();

    rerender(
      renderComposer({
        executionMode: 'chat',
      }),
    );

    expect(screen.queryByTestId('composer-agent-slot-2')).toBeNull();

    rerender(
      renderComposer({
        executionMode: 'dag',
        dagAgentCount: 4,
      }),
    );
    expect(screen.getByTestId('composer-agent-slot-4')).not.toBeNull();
  });

  it('enables Claude-tinted Fast Mode on native Claude models (keeping AGY off) and respects the catalog effort ceiling when switching back to Codex', async () => {
    const user = userEvent.setup();
    const onDelegateFullAccess = vi.fn();
    const onSelectionChange = vi.fn<(selection: ComposerSelection) => void>();

    // Catalog contract: all 4 native Claude models enable Fast Mode; all 6 AGY models keep it disabled
    for (const model of requireLoadedModelCatalog().models) {
      if (model.provider === 'claude' || model.provider === 'codex') {
        expect(model.supportsFastMode).toBe(true);
      } else {
        expect(model.supportsFastMode).toBe(false);
      }
    }

    render(renderComposer({ onDelegateFullAccess, onSelectionChange }));

    // 1. Select native Claude Opus 5.5 -> Fast Mode pill + popover header bolt visible with Claude provider tint
    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'Claude' }));
    await user.click(screen.getByRole('button', { name: 'Claude Opus 5.5' }));

    const claudeFastPill = screen.getByTestId('fast-mode-toggle');
    const claudeFastHeader = screen.getByTestId('fast-mode-toggle-popover');
    expect(claudeFastPill.getAttribute('data-provider')).toBe('claude');
    expect(claudeFastHeader.getAttribute('data-provider')).toBe('claude');

    // Activate Claude Fast Mode -> emits fastMode: true and renders Claude-tinted speed streak SVG
    await user.click(claudeFastHeader);
    expect(claudeFastPill.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('fast-mode-speed-animation').getAttribute('data-provider')).toBe(
      'claude',
    );
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'claude-opus-5-5',
      provider: 'claude',
      effect: 'high',
      fastMode: true,
    });

    // Turn Fast Mode back off so Claude Max solar wave overlay is observable
    await user.click(claudeFastHeader);
    expect(screen.queryByTestId('fast-mode-speed-animation')).toBeNull();

    // 2. Select 'max' on native Claude -> warm terracotta-orange Claude Max effect WITHOUT Full Access modal
    await user.click(screen.getByLabelText('이펙트 max 선택'));
    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(onDelegateFullAccess).not.toHaveBeenCalled();
    expect(screen.getByTestId('model-effect-trigger').getAttribute('data-max')).toBe('claude');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-max')).toBe('claude');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-max')).toBe('claude');
    expect(screen.getByTestId('effect-slider-thumb').getAttribute('data-max')).toBe('claude');
    expect(screen.getByTestId('max-solar-wave-animation')).not.toBeNull();
    const claudeMaxBanner = screen.getByTestId('max-active-status-banner');
    expect(claudeMaxBanner.getAttribute('data-max')).toBe('claude');
    expect(claudeMaxBanner.textContent).toContain('MAX 심층 추론 가동 중');
    expect(claudeMaxBanner.textContent).toContain('Claude Max Reasoning');
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'claude-opus-5-5',
      provider: 'claude',
      effect: 'max',
      fastMode: false,
    });

    // Switching providers must clear an unsupported effort without elevating permissions.
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'Codex' }));
    await user.click(screen.getByRole('button', { name: 'GPT-6 Luna' }));
    expect(screen.getByTestId('fast-mode-toggle').getAttribute('data-provider')).toBe('codex');

    await user.click(screen.getByLabelText('이펙트 max 선택'));
    expect(screen.queryByTestId('ultra-access-warning')).toBeNull();
    expect(onDelegateFullAccess).not.toHaveBeenCalled();
    expect(screen.getByTestId('model-effect-trigger').getAttribute('data-max')).toBe('codex');
    expect(screen.getByTestId('model-effect-slider-track').getAttribute('data-max')).toBe('codex');
    expect(screen.getByTestId('effect-slider-fill').getAttribute('data-max')).toBe('codex');
    expect(screen.getByTestId('effect-slider-thumb').getAttribute('data-max')).toBe('codex');
    expect(screen.queryByTestId('max-solar-wave-animation')).toBeNull();
    const codexMaxBanner = screen.getByTestId('max-active-status-banner');
    expect(codexMaxBanner.getAttribute('data-max')).toBe('codex');
    expect(codexMaxBanner.textContent).toContain('MAX 심층 추론 가동 중');
    expect(codexMaxBanner.textContent).toContain('Codex Max Reasoning');
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      modelId: 'gpt-6-luna',
      provider: 'codex',
      effect: 'max',
      fastMode: false,
    });

    // 4. DiscussionEffectCallout renders provider-matched Claude orange vs Codex purple Max callouts
    cleanup();
    const { rerender } = render(
      <DiscussionEffectCallout
        testIdSuffix="a"
        selectedEffect="max"
        provider="claude"
        effectBurstKey={1}
        reduceMotion={true}
      />,
    );
    const claudeDiscussionCallout = screen.getByTestId('discussion-seat-max-effect-a');
    expect(claudeDiscussionCallout.getAttribute('data-max')).toBe('claude');
    expect(claudeDiscussionCallout.textContent).toContain('Claude Max');

    rerender(
      <DiscussionEffectCallout
        testIdSuffix="a"
        selectedEffect="max"
        provider="codex"
        effectBurstKey={2}
        reduceMotion={true}
      />,
    );
    const codexDiscussionCallout = screen.getByTestId('discussion-seat-max-effect-a');
    expect(codexDiscussionCallout.getAttribute('data-max')).toBe('codex');
    expect(codexDiscussionCallout.textContent).toContain('Codex Max');

    rerender(
      <DiscussionEffectCallout
        testIdSuffix="a"
        selectedEffect="extra"
        provider="agy"
        modelId="gemini-helium"
        effectBurstKey={3}
        reduceMotion={true}
      />,
    );
    const heliumDiscussionCallout = screen.getByTestId('discussion-seat-extra-effect-a');
    expect(heliumDiscussionCallout.getAttribute('data-extra')).toBe('true');
    expect(heliumDiscussionCallout.getAttribute('data-extra-variant')).toBe('helium');
    expect(heliumDiscussionCallout.textContent).toContain('Helium Spectral');

    rerender(
      <DiscussionEffectCallout
        testIdSuffix="a"
        selectedEffect="extra"
        provider="agy"
        modelId="gemini-4-hydrogen"
        effectBurstKey={4}
        reduceMotion={true}
      />,
    );
    const quantumDiscussionCallout = screen.getByTestId('discussion-seat-extra-effect-a');
    expect(quantumDiscussionCallout.getAttribute('data-extra')).toBe('true');
    expect(quantumDiscussionCallout.getAttribute('data-extra-variant')).toBe('quantum');
    expect(quantumDiscussionCallout.textContent).toContain('Quantum Resonance');
  });
});
