import { useState, type ReactElement, type SubmitEvent } from 'react';
import type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
} from '../../api/runComposerSwarm';
import {
  SCHEDULE_DISCUSSION_MAX_ROUNDS,
  buildScheduledAction,
  buildScheduledCronExpression,
} from '../../api/scheduledActionBuilder';
import type { ScheduledCadence, ScheduledModelSelection } from '../../api/scheduledActionBuilder';
import type {
  CreateScheduleRequest,
  ForgeWorkspaceScope,
  SkillPackageItem,
  ScheduledExecutionKind,
  ScheduledTrigger,
} from '../../api/types';
import type { ApprovalMode } from '../types/uiModels';
import { CloseIcon } from '../icons/MonolineIcons';
import { ScheduledActionDetails } from './ScheduledActionDetails';
import { ScheduledTriggerFields } from './ScheduledTriggerFields';

const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

export interface ScheduledCreateFormProps {
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string;
  readonly activeWorkspacePath: string | null;
  readonly activeWorkspaceScope: ForgeWorkspaceScope | null;
  readonly skillPackages: readonly SkillPackageItem[];
  readonly defaultSelection: ScheduledModelSelection;
  readonly defaultChatApprovalMode: ApprovalMode;
  readonly defaultSwarmApprovalMode: ComposerApprovalMode;
  readonly defaultSwarmCount: number;
  readonly defaultSwarmSlots: readonly ComposerAgentSlotSpec[];
  readonly excludedModelIds: readonly string[];
  readonly onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>;
  readonly onClose: () => void;
}

function defaultLocalDateTime(): string {
  const local = new Date(Date.now() + 60_000 - new Date().getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function localTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function actionLabel(kind: ScheduledExecutionKind, stagedDagWaves: boolean): string {
  if (kind === 'discussion') return '토론';
  if (kind === 'swarm') return stagedDagWaves ? 'DAG' : 'Swarm';
  return '대화';
}

function readActionKind(value: string): ScheduledExecutionKind {
  if (value === 'discussion' || value === 'swarm') return value;
  return 'chat';
}

function resolveChatApproval(mode: ApprovalMode): 'full-access' | 'workspace-write' | 'read-only' {
  if (mode === 'full_access') return 'full-access';
  if (mode === 'approve_for_me') return 'workspace-write';
  return 'read-only';
}

function cadenceLabel(
  trigger: ScheduledTrigger,
  cadence: ScheduledCadence,
  localTime: string,
  weekday: number,
): string {
  if (trigger.kind === 'once') return `한 번 · ${new Date(trigger.runAtMs).toLocaleString()}`;
  if (cadence === 'daily') return `매일 ${localTime}`;
  if (cadence === 'weekly') return `매주 ${WEEKDAYS[weekday] ?? '요일'} ${localTime}`;
  if (cadence === 'every_30_minutes') return '매 30분마다';
  return '매시간 정각';
}

function buildSelectedTrigger(
  triggerKind: 'once' | 'cron',
  runAtLocal: string,
  cadence: ScheduledCadence,
  cronTime: string,
  weekday: number,
  timezone: string,
): ScheduledTrigger | string {
  if (triggerKind === 'once') {
    const runAtMs = new Date(runAtLocal).getTime();
    if (!Number.isFinite(runAtMs) || runAtMs <= Date.now()) {
      return '실행 시각은 현재보다 뒤여야 합니다.';
    }
    return { kind: 'once', runAtMs, timezone };
  }
  return {
    kind: 'cron',
    cronExpression: buildScheduledCronExpression(cadence, cronTime, weekday),
    timezone,
  };
}

export function ScheduledCreateForm(props: ScheduledCreateFormProps): ReactElement {
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState<ScheduledExecutionKind>('chat');
  const [triggerKind, setTriggerKind] = useState<'once' | 'cron'>('cron');
  const [cadence, setCadence] = useState<ScheduledCadence>('daily');
  const [cronTime, setCronTime] = useState('09:00');
  const [weekday, setWeekday] = useState(1);
  const [runAtLocal, setRunAtLocal] = useState(defaultLocalDateTime);
  const [skillPackageId, setSkillPackageId] = useState('');
  const [stagedDagWaves, setStagedDagWaves] = useState(false);
  const [swarmWriteAccess, setSwarmWriteAccess] = useState(false);
  const [discussionMaxRounds, setDiscussionMaxRounds] = useState(SCHEDULE_DISCUSSION_MAX_ROUNDS);
  const [discussionEnableWebSearch, setDiscussionEnableWebSearch] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timezone = localTimezone();

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const cleanedTitle = title.trim();
    const cleanedPrompt = prompt.trim();
    if (cleanedTitle.length === 0 || cleanedPrompt.length === 0) return;
    if (kind === 'swarm' && props.activeWorkspaceScope === null) {
      setError('Swarm 예약에는 등록된 Heterarchy 워크스페이스가 필요합니다.');
      return;
    }

    const triggerOrError = buildSelectedTrigger(
      triggerKind,
      runAtLocal,
      cadence,
      cronTime,
      weekday,
      timezone,
    );
    if (typeof triggerOrError === 'string') {
      setError(triggerOrError);
      return;
    }

    const resolvedWorkspaceName =
      props.activeWorkspaceName.trim().length > 0 ? props.activeWorkspaceName.trim() : 'Personal';
    const resolvedSwarmApproval: ComposerApprovalMode = swarmWriteAccess
      ? props.defaultSwarmApprovalMode === 'full_access'
        ? 'full_access'
        : 'approve_for_me'
      : 'ask_for_approval';

    setIsSubmitting(true);
    setError(null);
    try {
      const selectedPackage = skillPackageId.trim().length > 0 ? skillPackageId : null;
      const action = buildScheduledAction({
        kind,
        prompt: cleanedPrompt,
        workspaceId: props.activeWorkspaceId,
        workspaceName: resolvedWorkspaceName,
        workspacePath: props.activeWorkspacePath,
        workspaceScope: props.activeWorkspaceScope,
        modelId: props.defaultSelection.modelId,
        provider: props.defaultSelection.provider === 'agy' ? 'agy' : 'codex',
        effect: props.defaultSelection.effect,
        fastMode: props.defaultSelection.fastMode,
        chatApprovalMode: resolveChatApproval(props.defaultChatApprovalMode),
        swarmApprovalMode: resolvedSwarmApproval,
        swarmCount: Math.max(1, Math.min(12, Math.trunc(props.defaultSwarmCount))),
        swarmSlots: props.defaultSwarmSlots,
        swarmAuthority: null,
        excludedModelIds: props.excludedModelIds,
        stagedDagWaves,
        discussionMaxRounds,
        discussionEnableWebSearch,
      });
      await props.onCreateSchedule({
        title: cleanedTitle,
        workspaceId: props.activeWorkspaceId,
        workspaceName: resolvedWorkspaceName,
        promptText: cleanedPrompt,
        cronExpression: triggerOrError.kind === 'cron' ? triggerOrError.cronExpression : 'once',
        frequencyLabel: cadenceLabel(triggerOrError, cadence, cronTime, weekday),
        skillPackageId: selectedPackage,
        trigger: triggerOrError,
        action,
      });
      props.onClose();
    } catch (submitError: unknown) {
      setError(submitError instanceof Error ? submitError.message : '스케줄을 저장하지 못했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4"
      data-testid="scheduled-create-form"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">새 예약 만들기</h3>
        <button
          type="button"
          onClick={props.onClose}
          aria-label="예약 양식 닫기"
          className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--link)]"
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          예약 이름
          <input
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            placeholder="예: 매일 아침 설계 토론"
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          실행 방식
          <select
            value={kind}
            onChange={(event) => setKind(readActionKind(event.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          >
            <option value="chat">일반 대화</option>
            <option value="discussion">모델 토론</option>
            <option value="swarm">Swarm / DAG 작업</option>
          </select>
        </label>
        <ScheduledTriggerFields
          triggerKind={triggerKind}
          onTriggerKindChange={setTriggerKind}
          cadence={cadence}
          onCadenceChange={setCadence}
          localDateTime={runAtLocal}
          onLocalDateTimeChange={setRunAtLocal}
          cronTime={cronTime}
          onCronTimeChange={setCronTime}
          weekday={weekday}
          onWeekdayChange={setWeekday}
        />
      </div>
      <p className="text-xs text-[var(--muted-foreground)]">예약 시간대: <span className="font-mono">{timezone}</span></p>
      <ScheduledActionDetails
        kind={kind}
        skillPackages={props.skillPackages}
        skillPackageId={skillPackageId}
        onSkillPackageChange={setSkillPackageId}
        workspaceScopeReady={props.activeWorkspaceScope !== null}
        stagedDagWaves={stagedDagWaves}
        onStagedDagWavesChange={setStagedDagWaves}
        swarmWriteAccess={swarmWriteAccess}
        onSwarmWriteAccessChange={setSwarmWriteAccess}
        discussionMaxRounds={discussionMaxRounds}
        onDiscussionMaxRoundsChange={setDiscussionMaxRounds}
        discussionEnableWebSearch={discussionEnableWebSearch}
        onDiscussionEnableWebSearchChange={setDiscussionEnableWebSearch}
      />
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
        {kind === 'discussion' ? '토론 주제' : kind === 'swarm' ? 'Swarm 작업 지시' : '대화 메시지'}
        <textarea
          required
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={4000}
          rows={3}
          placeholder="예약 시 실행할 주제나 지시를 입력하세요."
          className="w-full resize-y px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        />
      </label>
      {error !== null ? <p role="alert" className="text-xs text-[var(--error)]">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={props.onClose}
          className="px-3.5 py-1.5 rounded-full text-xs text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
        >취소</button>
        <button
          type="submit"
          disabled={
            isSubmitting ||
            title.trim().length === 0 ||
            prompt.trim().length === 0 ||
            (kind === 'swarm' && props.activeWorkspaceScope === null)
          }
          className="px-4 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-45"
        >{isSubmitting ? '저장 중…' : `${actionLabel(kind, stagedDagWaves)} 예약 저장`}</button>
      </div>
    </form>
  );
}
