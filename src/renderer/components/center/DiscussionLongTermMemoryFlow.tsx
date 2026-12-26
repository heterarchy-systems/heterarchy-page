import type { ReactElement } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { DiscussionAdrDraftResponse, DiscussionAdrReceipt } from '../../api/types';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import { AlertIcon, ArchiveBookIcon, RefreshIcon } from '../icons/MonolineIcons';
import {
  AdrInlineApprovalForm,
  type AdrApproveCommitHandler,
  type AdrDraftEditsSnapshot,
} from './DiscussionAdrApprovalForm';
import {
  AdrDraftingStage,
  AdrSealedReceiptStage,
  AdrSealingStage,
} from './DiscussionMemoryStages';

export type { AdrDraftEditsSnapshot };

export interface DiscussionLongTermMemoryFlowProps {
  readonly moderatorModelName: string;
  readonly moderatorEffect: string;
  readonly adrDraftBusy: boolean;
  readonly adrCommitBusy: boolean;
  readonly adrDraft: DiscussionAdrDraftResponse | null;
  readonly adrReceipt: DiscussionAdrReceipt | null;
  readonly adrError: string | null;
  readonly canRun: boolean;
  readonly persistedEdits?: AdrDraftEditsSnapshot | null | undefined;
  readonly onPersistedEditsChange?: ((edits: AdrDraftEditsSnapshot) => void) | undefined;
  readonly onRequestDraft: () => void;
  readonly onCancelDraft: () => void;
  readonly onApproveCommit: AdrApproveCommitHandler;
}

const EASE_OUT_STANDARD = [0.22, 1, 0.36, 1] as const;

function MemoryErrorStage({
  adrError,
  canRun,
  onRequestDraft,
}: {
  readonly adrError: string;
  readonly canRun: boolean;
  readonly onRequestDraft: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)]"
    >
      <span className="inline-flex items-center gap-2">
        <AlertIcon className="size-4 shrink-0" />
        <span>{adrError}</span>
      </span>
      <button
        type="button"
        disabled={!canRun}
        onClick={onRequestDraft}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--secondary)] px-3 py-1 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary-hover)] disabled:opacity-45"
      >
        <RefreshIcon className="size-3.5 shrink-0" />
        <span>{t('discussionOutcome.memory.retry')}</span>
      </button>
    </div>
  );
}

function MemoryIdleStage({
  canRun,
  onRequestDraft,
}: {
  readonly canRun: boolean;
  readonly onRequestDraft: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs text-[var(--muted-foreground)]">
      <span>{t('discussionOutcome.memory.idleHint')}</span>
      <button
        type="button"
        disabled={!canRun}
        onClick={onRequestDraft}
        className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-1.5`}
      >
        <ArchiveBookIcon className="size-3.5 shrink-0" />
        <span>{t('discussionOutcome.memory.draftButton')}</span>
      </button>
    </div>
  );
}

type MemoryStageKind = 'sealing' | 'drafting' | 'review' | 'sealed' | 'error' | 'idle';

interface StageMotionPreset {
  readonly offset: { readonly opacity: number; readonly y?: number; readonly scale?: number };
  readonly exitOffset: { readonly opacity: number; readonly y?: number; readonly scale?: number };
  readonly duration: number;
}

const STAGE_MOTION_PRESETS: Record<MemoryStageKind, StageMotionPreset> = {
  sealing: { offset: { opacity: 0, scale: 0.985 }, exitOffset: { opacity: 0, scale: 0.985 }, duration: 0.16 },
  drafting: { offset: { opacity: 0, y: 6 }, exitOffset: { opacity: 0, y: -6 }, duration: 0.16 },
  review: { offset: { opacity: 0, y: 8 }, exitOffset: { opacity: 0, y: -6 }, duration: 0.18 },
  sealed: { offset: { opacity: 0, y: 8, scale: 0.99 }, exitOffset: { opacity: 0, y: -6 }, duration: 0.22 },
  error: { offset: { opacity: 0 }, exitOffset: { opacity: 0 }, duration: 0.15 },
  idle: { offset: { opacity: 0 }, exitOffset: { opacity: 0 }, duration: 0.15 },
};

function resolveMemoryStage(props: DiscussionLongTermMemoryFlowProps): {
  readonly kind: MemoryStageKind;
  readonly key: string;
  readonly content: ReactElement;
} {
  if (props.adrCommitBusy) {
    return { kind: 'sealing', key: 'sealing', content: <AdrSealingStage /> };
  }
  if (props.adrDraftBusy) {
    return {
      kind: 'drafting',
      key: 'drafting',
      content: (
        <AdrDraftingStage
          moderatorModelName={props.moderatorModelName}
          moderatorEffect={props.moderatorEffect}
          onCancelDraft={props.onCancelDraft}
        />
      ),
    };
  }
  if (props.adrDraft !== null) {
    return {
      kind: 'review',
      key: `review-${props.adrDraft.approvalToken}`,
      content: (
        <AdrInlineApprovalForm
          key={props.adrDraft.approvalToken}
          draft={props.adrDraft}
          initialEdits={props.persistedEdits ?? null}
          errorMessage={props.adrError}
          canRun={props.canRun}
          onEditsChange={props.onPersistedEditsChange}
          onRequestDraft={props.onRequestDraft}
          onApprove={props.onApproveCommit}
        />
      ),
    };
  }
  if (props.adrReceipt !== null) {
    return {
      kind: 'sealed',
      key: `sealed-${props.adrReceipt.noteId}-${props.adrReceipt.contentHash}`,
      content: (
        <AdrSealedReceiptStage
          receipt={props.adrReceipt}
          canRun={props.canRun}
          onRequestDraft={props.onRequestDraft}
        />
      ),
    };
  }
  if (props.adrError !== null) {
    return {
      kind: 'error',
      key: 'error',
      content: (
        <MemoryErrorStage
          adrError={props.adrError}
          canRun={props.canRun}
          onRequestDraft={props.onRequestDraft}
        />
      ),
    };
  }
  return {
    kind: 'idle',
    key: 'idle',
    content: <MemoryIdleStage canRun={props.canRun} onRequestDraft={props.onRequestDraft} />,
  };
}

export function DiscussionLongTermMemoryFlow(
  props: DiscussionLongTermMemoryFlowProps,
): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const stage = resolveMemoryStage(props);
  const preset = STAGE_MOTION_PRESETS[stage.kind];

  return (
    <section
      aria-label={t('discussionOutcome.memory.sectionAria')}
      data-testid="discussion-long-term-memory-flow"
      className="w-full border-t border-[var(--border)]/60 pt-5"
    >
      <div className="mx-auto w-full px-1 @xl:w-[92%]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={stage.key}
            initial={reduceMotion ? false : preset.offset}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : preset.exitOffset}
            transition={{
              duration: reduceMotion ? 0 : preset.duration,
              ease: EASE_OUT_STANDARD,
            }}
          >
            {stage.content}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
