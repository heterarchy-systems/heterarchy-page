import { useState, type ReactElement } from 'react';
import type {
  DiscussionEvidenceReceipt,
  DiscussionEvidenceRelation,
  DiscussionMechanicalEvidenceStatus,
  DiscussionOutcomeAxes,
  DiscussionQuestionStatus,
  DiscussionSpec,
  DiscussionStanceKind,
  DiscussionUnresolvedQuestion,
} from '../../api/types';
import {
  formatConsensusGradeLabel,
  formatEvidenceRelationLabel,
  formatEvidenceStatusLabel,
  formatMechanicalEvidenceStatusLabel,
  formatQuestionStatusLabel,
  formatStanceLabel,
} from './discussionMultipartyConfig';
import { TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  AlertIcon,
  ArchiveBookIcon,
  CheckIcon,
  ChevronRightIcon,
  DownloadFileIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';

export interface DiscussionOutcomePanelProps {
  readonly outcomeAxes?: DiscussionOutcomeAxes | null | undefined;
  readonly spec?: DiscussionSpec | null | undefined;
  readonly hasWorkspace: boolean;
  readonly onExportMarkdown?: (() => void) | undefined;
  readonly onOpenLongTermMemory?: (() => void) | undefined;
}

function stanceToneClass(stance: DiscussionStanceKind): string {
  switch (stance) {
    case 'support':
      return 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/30';
    case 'conditional_support':
      return 'bg-[var(--link-soft)] text-[var(--link)] border-[var(--link)]/30';
    case 'oppose':
      return 'bg-[var(--error-soft)] text-[var(--error)] border-[var(--error)]/30';
    case 'abstain':
      return 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/30';
    case 'no_response':
      return 'bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--border)]';
  }
}

function mechanicalStatusToneClass(status: DiscussionMechanicalEvidenceStatus): string {
  switch (status) {
    case 'local_hash_verified':
      return 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]';
    case 'reference_valid':
      return 'border-[var(--link)]/35 bg-[var(--link-soft)] text-[var(--link)]';
    case 'unverified_claim':
      return 'border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning)]';
    case 'fetch_or_match_failed':
      return 'border-[var(--error)]/35 bg-[var(--error-soft)] text-[var(--error)]';
  }
}

function modelRelationToneClass(relation: DiscussionEvidenceRelation | null): string {
  switch (relation) {
    case 'supports':
      return 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]';
    case 'contradicts':
      return 'border-[var(--error)]/30 bg-[var(--error-soft)] text-[var(--error)]';
    case 'insufficient':
      return 'border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]';
    case null:
      return 'border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]';
  }
}

function questionStatusToneClass(status: DiscussionQuestionStatus): string {
  switch (status) {
    case 'answered':
      return 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]';
    case 'partial':
      return 'border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning)]';
    case 'unanswered':
      return 'border-[var(--error)]/35 bg-[var(--error-soft)] text-[var(--error)]';
  }
}

function EvidenceReceiptsSection({
  receipts,
}: {
  readonly receipts: readonly DiscussionEvidenceReceipt[];
}): ReactElement | null {
  const [expanded, setExpanded] = useState(true);
  if (receipts.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="discussion-evidence-receipts-section"
      className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/40"
    >
      <button
        type="button"
        aria-expanded={expanded}
        data-testid="discussion-evidence-receipts-toggle"
        onClick={() => {
          setExpanded((prev) => !prev);
        }}
        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-[var(--foreground)]"
      >
        <span className="inline-flex items-center gap-1.5">
          <ChevronRightIcon
            className={`size-3.5 shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
          <ShieldIcon className="size-3.5 shrink-0 text-[var(--link)]" />
          <span>출처 검증 영수증 · 기계적 확인 vs 모델 의미 판단</span>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">
            {String(receipts.length)}건
          </span>
        </span>
        <span className="text-[11px] font-normal text-[var(--muted-foreground)]">
          기계적 출처 확인과 모델 지지·반박 판단은 분리 기록됩니다.
        </span>
      </button>

      {expanded ? (
        <div className="overflow-x-auto border-t border-[var(--card-border)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[var(--sidebar)] text-[11px] text-[var(--muted-foreground)]">
              <tr>
                <th className="border-b border-[var(--card-border)] px-3 py-1.5 font-semibold">
                  출처 · 위치
                </th>
                <th className="border-b border-[var(--card-border)] px-3 py-1.5 font-semibold">
                  기계적 출처 확인
                </th>
                <th className="border-b border-[var(--card-border)] px-3 py-1.5 font-semibold">
                  모델 의미 판단
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--card-border)]">
              {receipts.map((receipt, idx) => (
                <tr
                  key={`${receipt.sourceId}-${String(idx)}`}
                  data-testid={`discussion-evidence-receipt-row-${receipt.sourceId}`}
                >
                  <td className="px-3 py-2 align-top space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">
                        {receipt.sourceId}
                      </span>
                      {receipt.issueId !== null ? (
                        <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                          {receipt.issueId}
                        </span>
                      ) : null}
                      {receipt.claimId !== null ? (
                        <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                          {receipt.claimId}
                        </span>
                      ) : null}
                    </div>
                    <div className="break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                      {receipt.locator}
                    </div>
                  </td>
                  <td className="px-3 py-2 align-top space-y-1">
                    <span
                      data-testid={`discussion-evidence-mechanical-${receipt.sourceId}`}
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${mechanicalStatusToneClass(receipt.mechanicalStatus)}`}
                    >
                      {formatMechanicalEvidenceStatusLabel(receipt.mechanicalStatus)}
                    </span>
                    {receipt.contentSha256 !== null ? (
                      <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        sha256 {receipt.contentSha256.slice(0, 12)}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 align-top space-y-1">
                    <span
                      data-testid={`discussion-evidence-relation-${receipt.sourceId}`}
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${modelRelationToneClass(receipt.modelRelation)}`}
                    >
                      {formatEvidenceRelationLabel(receipt.modelRelation)}
                    </span>
                    {receipt.evaluatedBy !== null ? (
                      <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        평가: {receipt.evaluatedBy}
                      </div>
                    ) : null}
                    {receipt.reasonCode !== null ? (
                      <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        사유: {receipt.reasonCode}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function UnresolvedQuestionsSection({
  questions,
}: {
  readonly questions: readonly DiscussionUnresolvedQuestion[];
}): ReactElement | null {
  if (questions.length === 0) {
    return null;
  }
  const openCount = questions.filter((q) => q.status !== 'answered').length;

  return (
    <div
      data-testid="discussion-unresolved-questions-section"
      className="space-y-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)]/35 px-3 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
          <AlertIcon className="size-3.5 shrink-0 text-[var(--warning)]" />
          <span>미해결 · 재질문 질문 기록</span>
        </div>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          미해결 {String(openCount)} / 전체 {String(questions.length)}건
        </span>
      </div>

      <div className="space-y-1.5">
        {questions.map((item) => (
          <div
            key={item.questionId}
            data-testid={`discussion-unresolved-question-${item.questionId}`}
            className="space-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">
                {item.issueId}
              </span>
              <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
                {item.participantId}
              </span>
              <span
                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${questionStatusToneClass(item.status)}`}
              >
                {formatQuestionStatusLabel(item.status)}
              </span>
              <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                재질문 {String(item.reaskCount)}회
              </span>
              {item.reasonCode !== null ? (
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  사유: {item.reasonCode}
                </span>
              ) : null}
            </div>
            <p className="text-xs leading-relaxed text-[var(--foreground)]">{item.question}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DiscussionOutcomePanel({
  outcomeAxes,
  spec,
  hasWorkspace,
  onExportMarkdown,
  onOpenLongTermMemory,
}: DiscussionOutcomePanelProps): ReactElement | null {
  if (outcomeAxes == null) {
    return null;
  }

  const debaters = (spec?.participants ?? []).filter((p) => p.role === 'debater');
  const participantIds =
    debaters.length > 0
      ? debaters.map((p) => ({ id: p.participantId, label: p.displayName }))
      : Array.from(
          new Set(outcomeAxes.issueOutcomes.flatMap((io) => io.stances.map((s) => s.participantId))),
        ).map((id) => ({ id, label: id }));

  return (
    <section
      aria-label="4축 토론 결과 및 입장 매트릭스"
      data-testid="discussion-outcome-axes-panel"
      className="w-full space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] pb-3">
        <div className="flex items-center gap-2">
          <ShieldIcon className="size-4 text-[var(--link)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            4축 결과 요약 및 쟁점별 참가자 입장 매트릭스
          </h3>
        </div>
        <span className="text-[11px] text-[var(--muted-foreground)]">
          토론 종료는 사실 검증 완료나 자동 실행 승인을 의미하지 않습니다.
        </span>
      </div>

      {/* 4-Axis Cards */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div
          data-testid="discussion-outcome-axis-termination"
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 p-3 space-y-1"
        >
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">종료 사유</div>
          <div className="text-xs font-semibold text-[var(--foreground)]">
            {outcomeAxes.terminationAxis}
          </div>
        </div>

        <div
          data-testid="discussion-outcome-axis-consensus"
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 p-3 space-y-1"
        >
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">쟁점 판정</div>
          <div className="text-xs font-semibold text-[var(--foreground)] tabular-nums">
            총 {String(outcomeAxes.issueOutcomes.length)}건 (미검토{' '}
            {String(outcomeAxes.unreviewedIssueIds.length)}건)
          </div>
        </div>

        <div
          data-testid="discussion-outcome-axis-participation"
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 p-3 space-y-1"
        >
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">참여 완전성</div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] tabular-nums">
            {outcomeAxes.participationCompleteness.complete ? (
              <CheckIcon className="size-3.5 text-[var(--success)]" />
            ) : (
              <AlertIcon className="size-3.5 text-[var(--warning)]" />
            )}
            <span>
              {outcomeAxes.participationCompleteness.complete ? '필수 응답 완료' : '일부 누락'} (
              {String(outcomeAxes.participationCompleteness.requiredCompleted)}/
              {String(outcomeAxes.participationCompleteness.requiredTotal)})
            </span>
          </div>
        </div>

        <div
          data-testid="discussion-outcome-axis-evidence"
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 p-3 space-y-1"
        >
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">근거 상태</div>
          <div className="text-xs font-semibold text-[var(--foreground)]">
            {formatEvidenceStatusLabel(outcomeAxes.evidenceStatus)}
          </div>
        </div>
      </div>

      {/* Missing participation alerts */}
      {outcomeAxes.participationCompleteness.missing.length > 0 ? (
        <div
          data-testid="discussion-participation-missing-list"
          className="rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)]/50 px-3 py-2 text-xs text-[var(--foreground)] space-y-1"
        >
          <div className="font-semibold text-[var(--warning)]">참여 누락 · 미응답 기록</div>
          {outcomeAxes.participationCompleteness.missing.map((miss, idx) => (
            <div key={`${miss.participantId}-${miss.phaseId}-${String(idx)}`} className="text-[11px]">
              <span className="font-mono font-semibold">{miss.participantId}</span> ({miss.phaseId}):{' '}
              {miss.reason}
            </div>
          ))}
        </div>
      ) : null}

      {/* Issue x Participant Stance Matrix */}
      {outcomeAxes.issueOutcomes.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-[var(--card-border)]">
          <table
            data-testid="discussion-stance-matrix"
            className="w-full border-collapse text-left text-xs"
          >
            <thead className="bg-[var(--sidebar)] text-[11px] text-[var(--muted-foreground)]">
              <tr>
                <th className="border-b border-[var(--card-border)] px-3 py-2 font-semibold">
                  쟁점 · 결론안
                </th>
                <th className="border-b border-[var(--card-border)] px-3 py-2 font-semibold">
                  합의 등급 · 근거
                </th>
                {participantIds.map((p) => (
                  <th
                    key={p.id}
                    className="border-b border-[var(--card-border)] px-3 py-2 font-semibold"
                  >
                    <div>{p.label}</div>
                    <div className="font-mono text-[11px] opacity-75">{p.id}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--card-border)]">
              {outcomeAxes.issueOutcomes.map((issue) => (
                <tr key={`${issue.issueId}-${String(issue.draftRevision)}`}>
                  <td className="px-3 py-2.5 align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">
                        {issue.issueId}
                      </span>
                      <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                        rev {String(issue.draftRevision)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--foreground)]">
                      {issue.summary}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 align-top space-y-1">
                    <span
                      data-testid={`discussion-issue-grade-${issue.issueId}`}
                      className="inline-flex rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-semibold text-[var(--foreground)]"
                    >
                      {formatConsensusGradeLabel(issue.grade)}
                    </span>
                    {issue.modifiedFromDraft ? (
                      <div
                        data-testid={`discussion-issue-modified-badge-${issue.issueId}`}
                        className="text-[11px] font-medium text-[var(--warning)]"
                      >
                        5단계 문안 변경됨 (전원 합의 비승격)
                      </div>
                    ) : null}
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {formatEvidenceStatusLabel(issue.evidenceStatus)}
                    </div>
                  </td>
                  {participantIds.map((p) => {
                    const entry = issue.stances.find((s) => s.participantId === p.id);
                    const stanceKind: DiscussionStanceKind = entry?.stance ?? 'no_response';
                    return (
                      <td key={p.id} className="px-3 py-2.5 align-top space-y-1">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${stanceToneClass(stanceKind)}`}
                        >
                          {formatStanceLabel(stanceKind)}
                        </span>
                        {entry?.conditionOrReason !== null && entry?.conditionOrReason !== undefined ? (
                          <p className="text-[11px] leading-snug text-[var(--muted-foreground)]">
                            {entry.conditionOrReason}
                          </p>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <EvidenceReceiptsSection receipts={outcomeAxes.evidenceReceipts ?? []} />

      <UnresolvedQuestionsSection questions={outcomeAxes.unresolvedQuestions ?? []} />

      {/* Non-code general discussion follow-up bar */}
      {!hasWorkspace ? (
        <div
          data-testid="discussion-general-followup-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 px-3.5 py-2.5"
        >
          <span className="text-xs text-[var(--muted-foreground)]">
            프로젝트 미연결 범용 토론입니다. 범용 결정 브리프 내보내기 또는 Alexandria 장기 기억으로 보관할 수 있습니다.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {onExportMarkdown !== undefined ? (
              <button
                type="button"
                data-testid="discussion-export-general-brief-btn"
                onClick={onExportMarkdown}
                className={TW_BTN_SECONDARY}
              >
                <DownloadFileIcon className="size-3.5" />
                <span>범용 결정 브리프 내보내기</span>
              </button>
            ) : null}
            {onOpenLongTermMemory !== undefined ? (
              <button
                type="button"
                data-testid="discussion-open-general-ltm-btn"
                onClick={onOpenLongTermMemory}
                className={TW_BTN_SECONDARY}
              >
                <ArchiveBookIcon className="size-3.5" />
                <span>Alexandria 장기 기억 저장</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
