import type { ReactElement } from 'react';
import {
  SCHEDULE_DISCUSSION_MAX_ROUNDS,
  SCHEDULE_DISCUSSION_MODEL_IDS,
} from '../../api/scheduledActionBuilder';
import type { SkillPackageItem, ScheduledExecutionKind } from '../../api/types';
import { GitBranchIcon, SwarmNodesIcon } from '../icons/MonolineIcons';

const ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface ScheduledActionDetailsProps {
  readonly kind: ScheduledExecutionKind;
  readonly skillPackages: readonly SkillPackageItem[];
  readonly skillPackageId: string;
  readonly onSkillPackageChange: (value: string) => void;
  readonly workspaceScopeReady: boolean;
  readonly stagedDagWaves: boolean;
  readonly onStagedDagWavesChange: (staged: boolean) => void;
  readonly swarmWriteAccess: boolean;
  readonly onSwarmWriteAccessChange: (writeAccess: boolean) => void;
  readonly discussionMaxRounds: number;
  readonly onDiscussionMaxRoundsChange: (rounds: number) => void;
  readonly discussionEnableWebSearch: boolean;
  readonly onDiscussionEnableWebSearchChange: (enabled: boolean) => void;
}

function SwarmExecutionPolicySection(props: ScheduledActionDetailsProps): ReactElement {
  const stagedDag = props.stagedDagWaves;
  const writeAccess = props.swarmWriteAccess;
  return (
    <div className="space-y-3 p-3.5 rounded-2xl bg-[var(--secondary)]/55 border border-[var(--card-border)]">
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[var(--foreground)]">오케스트레이션 방식</span>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="오케스트레이션 방식">
          <button
            type="button"
            aria-pressed={!stagedDag}
            onClick={() => props.onStagedDagWavesChange(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              !stagedDag
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            <SwarmNodesIcon className="w-3.5 h-3.5" />
            <span>자율 Swarm 협업</span>
          </button>
          <button
            type="button"
            aria-pressed={stagedDag}
            onClick={() => props.onStagedDagWavesChange(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              stagedDag
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            <GitBranchIcon className="w-3.5 h-3.5" />
            <span>단계형 DAG (3-Wave)</span>
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[var(--foreground)]">워크스페이스 권한 정책</span>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="워크스페이스 권한 정책">
          <button
            type="button"
            aria-pressed={!writeAccess}
            onClick={() => props.onSwarmWriteAccessChange(false)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              !writeAccess
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            읽기 전용 분석 (Lease 불필요)
          </button>
          <button
            type="button"
            aria-pressed={writeAccess}
            onClick={() => props.onSwarmWriteAccessChange(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              writeAccess
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            단기 쓰기 Lease 자동 발급·반납
          </button>
        </div>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {writeAccess
            ? '실행 시점에 단독 쓰기 잠금과 단기 Lease를 자동 발급하고 완료 즉시 반납합니다. 다른 세션이 점유 중이면 안전하게 차단됩니다.'
            : '수동 Lease UUID 입력 없이 백엔드 데몬이 안전하게 읽기 전용으로 실행합니다.'}
        </p>
      </div>

      {!props.workspaceScopeReady ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          등록된 Heterarchy 워크스페이스를 선택해야 Swarm을 예약할 수 있습니다.
        </p>
      ) : null}
    </div>
  );
}

function DiscussionScheduleSection(props: ScheduledActionDetailsProps): ReactElement {
  const rounds = props.discussionMaxRounds || SCHEDULE_DISCUSSION_MAX_ROUNDS;
  const webSearch = props.discussionEnableWebSearch;
  return (
    <div className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--secondary)]/55 border border-[var(--card-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="최대 라운드">
          <span className="text-xs font-medium text-[var(--foreground)] mr-1">라운드</span>
          {ROUND_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={rounds === option}
              onClick={() => props.onDiscussionMaxRoundsChange(option)}
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs tabular-nums transition-colors ${
                rounds === option
                  ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                  : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
              }`}
            >
              {String(option)}R
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={webSearch}
          onClick={() => props.onDiscussionEnableWebSearchChange(!webSearch)}
          className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
            webSearch
              ? 'bg-[var(--link)]/15 text-[var(--link)] border-[var(--link)]/40'
              : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
          }`}
        >
          {webSearch ? '웹 검색 허용' : '웹 검색 끔'}
        </button>
      </div>
      <p className="text-xs text-[var(--muted-foreground)] tabular-nums">
        사용 모델: {SCHEDULE_DISCUSSION_MODEL_IDS.join(' · ')} · {String(rounds)}라운드 · 웹 검색 {webSearch ? '켜짐' : '끔'}
      </p>
    </div>
  );
}

export function ScheduledActionDetails(props: ScheduledActionDetailsProps): ReactElement {
  return (
    <>
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
        스킬 패키지
        <select
          value={props.skillPackageId}
          onChange={(event) => props.onSkillPackageChange(event.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        >
          <option value="">선택 안 함</option>
          {props.skillPackages.map((item) => (
            <option key={item.packageId} value={item.packageId}>
              ${item.packageId} · {item.displayName}
            </option>
          ))}
        </select>
      </label>
      {props.kind === 'swarm' ? <SwarmExecutionPolicySection {...props} /> : null}
      {props.kind === 'discussion' ? <DiscussionScheduleSection {...props} /> : null}
    </>
  );
}
