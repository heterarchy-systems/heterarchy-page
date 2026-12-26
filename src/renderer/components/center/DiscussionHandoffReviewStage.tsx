import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { DagBlueprintDraftItem, DiscussionPlanHandoffResponse } from '../../api/types';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  EditPencilIcon,
  FolderClosedIcon,
  RefreshIcon,
} from '../icons/MonolineIcons';

export interface DiscussionHandoffReviewStageProps {
  readonly sessionId: string;
  readonly planDraft: DiscussionPlanHandoffResponse;
  readonly resolvedPlanTitle: string;
  readonly resolvedCitedPaths: readonly string[];
  readonly editedPrompt: string;
  readonly planViewMode: 'preview' | 'edit';
  readonly citedPathsOpen: boolean;
  readonly additionalInstructions: string;
  readonly regenerating: boolean;
  readonly reduceMotion: boolean;
  readonly onChangePlanViewMode: (mode: 'preview' | 'edit') => void;
  readonly onChangeEditedPrompt: (next: string) => void;
  readonly onToggleCitedPaths: () => void;
  readonly onChangeAdditionalInstructions: (next: string) => void;
  readonly onRegeneratePlan: (additionalInstructions?: string) => Promise<void>;
  readonly onPreviewCitedPath?: ((relativePath: string) => void) | undefined;
  readonly onOpenBlueprintInStudio?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onApprovePlan: () => void;
}

export function DiscussionHandoffReviewStage({
  sessionId,
  planDraft,
  resolvedPlanTitle,
  resolvedCitedPaths,
  editedPrompt,
  planViewMode,
  citedPathsOpen,
  additionalInstructions,
  regenerating,
  reduceMotion,
  onChangePlanViewMode,
  onChangeEditedPrompt,
  onToggleCitedPaths,
  onChangeAdditionalInstructions,
  onRegeneratePlan,
  onPreviewCitedPath,
  onOpenBlueprintInStudio,
  onApprovePlan,
}: DiscussionHandoffReviewStageProps): ReactElement {
  const { t } = useTranslation();

  return (
    <motion.div
      key="handoff-stage-planning-review"
      data-testid="discussion-handoff-planning-stage"
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-4 pt-1"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="discussion-handoff-plan-prompt"
            className="text-xs font-semibold text-[var(--foreground)]"
          >
            {t('discussionOutcome.handoff.planPromptLabel')}
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('discussionOutcome.handoff.charCount', { count: editedPrompt.trim().length })}
            </span>
            <div
              role="group"
              aria-label={t('discussionOutcome.handoff.planViewToggleAria')}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
            >
              <button
                type="button"
                data-testid="discussion-handoff-mode-preview"
                aria-pressed={planViewMode === 'preview'}
                onClick={() => {
                  onChangePlanViewMode('preview');
                }}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  planViewMode === 'preview'
                    ? 'bg-[var(--background)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{t('discussionOutcome.modals.adrPreview')}</span>
              </button>
              <button
                type="button"
                data-testid="discussion-handoff-mode-edit"
                aria-pressed={planViewMode === 'edit'}
                onClick={() => {
                  onChangePlanViewMode('edit');
                }}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  planViewMode === 'edit'
                    ? 'bg-[var(--background)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <EditPencilIcon className="size-3 shrink-0" />
                <span>{t('discussionOutcome.handoff.editDirect')}</span>
              </button>
            </div>
          </div>
        </div>

        {planViewMode === 'preview' ? (
          <div
            data-testid="discussion-handoff-markdown-preview"
            className="codex-scroll max-h-96 overflow-y-auto border-b border-[var(--border)]/60 py-3"
          >
            <MarkdownContent text={editedPrompt} />
          </div>
        ) : (
          <textarea
            id="discussion-handoff-plan-prompt"
            data-testid="discussion-handoff-plan-textarea"
            rows={10}
            disabled={regenerating}
            value={editedPrompt}
            onChange={(event) => {
              onChangeEditedPrompt(event.target.value);
            }}
            className="codex-scroll w-full resize-y border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-2 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
          />
        )}
      </div>

      {resolvedCitedPaths.length > 0 ? (
        <div className="space-y-1.5">
          <button
            type="button"
            data-testid="handoff-cited-paths-toggle"
            aria-expanded={citedPathsOpen}
            onClick={onToggleCitedPaths}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg py-0.5 text-[11px] font-semibold text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
          >
            <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />
            <span>{t('discussionOutcome.handoff.citedPaths')}</span>
            <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--foreground)] tabular-nums">
              {t('discussionOutcome.issues.itemCount', { count: resolvedCitedPaths.length })}
            </span>
            <span className="text-[10px]">
              {t(citedPathsOpen ? 'discussionOutcome.compaction.collapse' : 'discussionOutcome.compaction.expand')}
            </span>
            <ChevronDownIcon
              className={`size-3 shrink-0 transition-transform duration-150 ${
                citedPathsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {citedPathsOpen ? (
            <div
              data-testid="handoff-cited-paths-list"
              className="codex-scroll flex max-h-44 flex-wrap items-center gap-1.5 overflow-y-auto"
            >
              {resolvedCitedPaths.map((citedPath) =>
                onPreviewCitedPath !== undefined ? (
                  <button
                    key={citedPath}
                    type="button"
                    onClick={() => {
                      onPreviewCitedPath(citedPath);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--link)] transition-colors duration-150 hover:bg-[var(--secondary)]"
                  >
                    <FolderClosedIcon className="size-3 shrink-0" />
                    <span>{citedPath}</span>
                  </button>
                ) : (
                  <span
                    key={citedPath}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                  >
                    <FolderClosedIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
                    <span>{citedPath}</span>
                  </span>
                ),
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <input
            type="text"
            disabled={regenerating}
            value={additionalInstructions}
            onChange={(event) => {
              onChangeAdditionalInstructions(event.target.value);
            }}
            placeholder={t('discussionOutcome.handoff.extraPlaceholder')}
            aria-label={t('discussionOutcome.handoff.extraAria')}
            className="min-w-0 max-w-sm flex-1 border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-1.5 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
          />
          <button
            type="button"
            data-testid="discussion-handoff-regenerate-button"
            disabled={regenerating}
            onClick={() => {
              const extra = additionalInstructions.trim();
              void onRegeneratePlan(extra.length > 0 ? extra : undefined);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
          >
            <RefreshIcon
              className={
                regenerating ? 'size-3.5 animate-spin motion-reduce:animate-none' : 'size-3.5'
              }
            />
            <span>
              {t(regenerating ? 'discussionOutcome.handoff.regenerating' : 'discussionOutcome.handoff.regenerate')}
            </span>
          </button>
        </div>

        {planDraft.dagBlueprint !== undefined &&
        planDraft.dagBlueprint !== null &&
        onOpenBlueprintInStudio !== undefined ? (
          <button
            type="button"
            data-testid="discussion-open-blueprint-studio-btn"
            onClick={() => {
              const planId = planDraft.planId ?? String(planDraft.generatedAtMs);
              onOpenBlueprintInStudio({
                id: `${sessionId}:${planId}`,
                sessionId,
                planId,
                title: resolvedPlanTitle,
                promptText: editedPrompt,
                blueprint: planDraft.dagBlueprint ?? null,
                generatedAtMs: planDraft.generatedAtMs,
                launchedRunId: null,
              });
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
          >
            <span>{t('discussionOutcome.handoff.openBlueprintStudio')}</span>
          </button>
        ) : null}

        <button
          type="button"
          data-testid="discussion-handoff-approve-plan-button"
          disabled={regenerating || editedPrompt.trim().length === 0}
          onClick={onApprovePlan}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
        >
          <span>{t('discussionOutcome.handoff.approvePlan')}</span>
          <ArrowRightIcon className="size-3.5 shrink-0" />
        </button>
      </div>
    </motion.div>
  );
}
