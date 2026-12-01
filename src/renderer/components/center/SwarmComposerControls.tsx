import {
  useLayoutEffect,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { ModelEffectPicker } from './ModelEffectPicker';
import { SubagentPolicyToggle } from './SubagentPolicyToggle';

const MAX_COMPOSER_TEXTAREA_HEIGHT_PX = 240;

export interface SwarmCoordinatorCardProps {
  readonly swarmAgentCount: number;
  readonly activeModel: BenchmarkModelSpec;
  readonly activeEffect: string;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly coordinatorAllowSubagents: boolean;
  readonly suspendOutsideDismiss: boolean;
  readonly disabled: boolean;
  readonly onToggleCoordinatorSubagents: () => void;
  readonly onSelectModel: (model: BenchmarkModelSpec) => void;
  readonly onRequestEffectChange: (effect: string) => void;
  readonly onResetEffect: () => void;
  readonly onPopoverClose: () => void;
}

export function SwarmCoordinatorCard({
  swarmAgentCount,
  activeModel,
  activeEffect,
  allowedModels,
  modelAvailability,
  coordinatorAllowSubagents,
  suspendOutsideDismiss,
  disabled,
  onToggleCoordinatorSubagents,
  onSelectModel,
  onRequestEffectChange,
  onResetEffect,
  onPopoverClose,
}: SwarmCoordinatorCardProps): ReactElement {
  return (
    <div
      data-testid="composer-swarm-coordinator-card"
      className="swarm-emerald-coordinator-box flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border"
    >
      <div className="flex-1 min-w-0 space-y-0.5">
        <div className="text-sm font-semibold text-[var(--foreground)]">
          Coordinator 모델을 선택해주세요
        </div>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
          최대 {swarmAgentCount}명 범위에서 작업 난이도에 맞는 인원과 모델을 자율 결정합니다.
        </p>
      </div>

      <div className="inline-flex flex-wrap items-center gap-2 shrink-0">
        <SubagentPolicyToggle
          role="COORDINATOR"
          enabled={coordinatorAllowSubagents}
          disabled={disabled}
          size="sm"
          testId="swarm-coordinator-subagents-toggle"
          ariaLabel="Swarm Coordinator 서브에이전트 허용"
          onToggle={onToggleCoordinatorSubagents}
        />

        <ModelEffectPicker
          activeModel={activeModel}
          activeEffect={activeEffect}
          allowedModels={allowedModels}
          modelAvailability={modelAvailability}
          allowFastMode={false}
          size="lg"
          tone="emerald"
          popoverPlacement="top-right"
          testIdPrefix="swarm-coordinator-"
          triggerAriaLabel="Swarm Coordinator 모델 및 추론 수준 선택"
          suspendOutsideDismiss={suspendOutsideDismiss}
          disabled={disabled}
          onSelectModel={onSelectModel}
          onRequestEffectChange={onRequestEffectChange}
          onResetEffect={onResetEffect}
          onPopoverClose={onPopoverClose}
        />
      </div>
    </div>
  );
}

export interface ComposerPromptTextareaProps {
  readonly textareaRef: RefObject<HTMLTextAreaElement | null>;
  readonly value: string;
  readonly executionMode: 'chat' | 'dag' | 'swarm';
  readonly activeAgentCount: number;
  readonly swarmAgentCount: number;
  readonly onChange: (nextValue: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onPaste?: ((event: ClipboardEvent<HTMLTextAreaElement>) => void) | undefined;
}

export function ComposerPromptTextarea({
  textareaRef,
  value,
  executionMode,
  activeAgentCount,
  swarmAgentCount,
  onChange,
  onKeyDown,
  onPaste,
}: ComposerPromptTextareaProps): ReactElement {
  const minRows = executionMode === 'chat' ? 1 : 3;

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (el === null) {
      return;
    }
    el.style.height = 'auto';
    const scrollHeight = el.scrollHeight;
    if (scrollHeight > 0) {
      const clamped = Math.min(scrollHeight, MAX_COMPOSER_TEXTAREA_HEIGHT_PX);
      el.style.height = `${String(clamped)}px`;
      el.style.overflowY = scrollHeight > MAX_COMPOSER_TEXTAREA_HEIGHT_PX ? 'auto' : 'hidden';
    }
  }, [textareaRef, value, executionMode]);

  const placeholder =
    executionMode === 'dag'
      ? `DAG 스타일 CLI 대화 주제 입력 (${String(activeAgentCount)}개 순차 요청 · $ / 명령어 지원)`
      : executionMode === 'swarm'
        ? `Swarm 미션 입력 (Coordinator가 최대 ${String(swarmAgentCount)}명 안에서 자율 편성 · $ / 명령어 지원)`
        : 'Ask Heterarchy anything, $ or / for skills and commands';

  return (
    <textarea
      ref={textareaRef}
      rows={minRows}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      placeholder={placeholder}
      aria-label="Prompt composer"
      data-testid="prompt-composer-textarea"
      className="w-full resize-none bg-transparent text-sm leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none codex-scroll"
    />
  );
}
