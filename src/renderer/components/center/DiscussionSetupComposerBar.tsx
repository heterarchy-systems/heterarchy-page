import type { KeyboardEvent, ReactElement, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillPackageItem } from '../../api/types';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import type { useImageAttachments } from '../common/imageAttachments';
import {
  ArrowRightIcon,
  CloseIcon,
  ImageIcon,
  SkillsLayersIcon,
} from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';
import { PastedDocumentCardsStrip } from './ComposerDocumentAttachmentsBar';
import {
  mergeExpandedAttachmentIntoDraft,
  type usePastedTextAttachments,
} from './composerDocumentAttachments';
import { DiscussionImageAttachmentsBar } from './DiscussionImageAttachmentsBar';
import { UiMockupPillToggle } from './UiMockupPillToggle';

interface DiscussionSkillPopoverProps {
  readonly matchingPackages: readonly SkillPackageItem[];
  readonly matchingSkills: readonly WorkspaceSkillView[];
  readonly attachedSkillIds: readonly string[];
  readonly onClose: () => void;
  readonly onAttachSkillPackage: (pkg: SkillPackageItem) => void;
  readonly onAttachSkillId: (skillId: string) => void;
  readonly onRemoveSkillId: (skillId: string) => void;
}

function DiscussionSkillPopover({
  matchingPackages,
  matchingSkills,
  attachedSkillIds,
  onClose,
  onAttachSkillPackage,
  onAttachSkillId,
  onRemoveSkillId,
}: DiscussionSkillPopoverProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="discussion-skill-popover"
      className="absolute right-0 bottom-full left-0 z-40 mb-2 overflow-hidden rounded-2xl border border-[var(--debate-border)] bg-[var(--card)] p-2 shadow-[var(--shadow-modal)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--card-border)] px-2.5 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
          <SkillsLayersIcon className="size-3.5 text-[var(--debate-muted)]" />
          <span>{t('discussionRoom.composer.skillPickerTitle')}</span>
        </span>
        <button
          type="button"
          aria-label={t('discussionRoom.composer.closeSkillList')}
          onClick={onClose}
          className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>

      <div className="codex-scroll max-h-56 space-y-1 overflow-y-auto pt-1.5">
        {matchingPackages.length === 0 && matchingSkills.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-[var(--muted-foreground)]">
            {t('discussionRoom.composer.noSkills')}
          </div>
        ) : null}

        {matchingPackages.length > 0 ? (
          <div className="space-y-0.5">
            <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionRoom.composer.skillPackages')}
            </div>
            {matchingPackages.map((pkg) => (
              <button
                key={pkg.packageId}
                type="button"
                onClick={() => { onAttachSkillPackage(pkg); }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--secondary)]"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                    ${pkg.packageId} · {pkg.displayName}
                  </div>
                  <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                    {pkg.skillIds.map((id) => `$${id}`).join(', ')}
                  </div>
                </div>
                <span className="shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                  {t('discussionRoom.composer.packageSkillCount', { count: pkg.skillIds.length })}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {matchingSkills.length > 0 ? (
          <div className="space-y-0.5">
            <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionRoom.composer.individualSkills')}
            </div>
            {matchingSkills.map((skill) => {
              const isAttached = attachedSkillIds.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => {
                    if (isAttached) {
                      onRemoveSkillId(skill.id);
                    } else {
                      onAttachSkillId(skill.id);
                    }
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--secondary)]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                      ${skill.id}
                    </div>
                    <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                      {skill.description.length > 0 ? skill.description : skill.name}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
                    {t(isAttached ? 'discussionRoom.composer.applied' : 'discussionRoom.composer.add')}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface DiscussionSetupComposerBarProps {
  readonly skillPickerContainerRef: RefObject<HTMLDivElement | null>;
  readonly goalInputRef: RefObject<HTMLTextAreaElement | null>;
  readonly starterImageInputRef: RefObject<HTMLInputElement | null>;
  readonly starterImages: ReturnType<typeof useImageAttachments>;
  readonly starterPastedDocs: ReturnType<typeof usePastedTextAttachments>;
  readonly goal: string;
  readonly onChangeGoal: (next: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onSubmit: () => void;
  readonly skillPopoverOpen: boolean;
  readonly onToggleSkillPopover: () => void;
  readonly onCloseSkillPopover: () => void;
  readonly matchingPackages: readonly SkillPackageItem[];
  readonly matchingSkills: readonly WorkspaceSkillView[];
  readonly attachedSkillIds: readonly string[];
  readonly onAttachSkillPackage: (pkg: SkillPackageItem) => void;
  readonly onAttachSkillId: (skillId: string) => void;
  readonly onRemoveSkillId: (skillId: string) => void;
  readonly enableUiMockups: boolean;
  readonly onToggleUiMockups: () => void;
  readonly hasBlockedSeats: boolean;
  readonly statusLineText: string;
  readonly canStart: boolean;
  readonly isSubmitting: boolean;
}

export function DiscussionSetupComposerBar({
  skillPickerContainerRef,
  goalInputRef,
  starterImageInputRef,
  starterImages,
  starterPastedDocs,
  goal,
  onChangeGoal,
  onKeyDown,
  onSubmit,
  skillPopoverOpen,
  onToggleSkillPopover,
  onCloseSkillPopover,
  matchingPackages,
  matchingSkills,
  attachedSkillIds,
  onAttachSkillPackage,
  onAttachSkillId,
  onRemoveSkillId,
  enableUiMockups,
  onToggleUiMockups,
  hasBlockedSeats,
  statusLineText,
  canStart,
  isSubmitting,
}: DiscussionSetupComposerBarProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      ref={skillPickerContainerRef}
      className="relative shrink-0 border-t border-[var(--card-border)] bg-[var(--background)] px-4 pt-3 pb-4 sm:px-8"
    >
      <div className="relative mx-auto w-full max-w-6xl 2xl:max-w-7xl">
        {skillPopoverOpen ? (
          <DiscussionSkillPopover
            matchingPackages={matchingPackages}
            matchingSkills={matchingSkills}
            attachedSkillIds={attachedSkillIds}
            onClose={onCloseSkillPopover}
            onAttachSkillPackage={onAttachSkillPackage}
            onAttachSkillId={onAttachSkillId}
            onRemoveSkillId={onRemoveSkillId}
          />
        ) : null}

        <form
          data-running="false"
          onDragOver={starterImages.handleDragOver}
          onDragLeave={starterImages.handleDragLeave}
          onDrop={starterImages.handleDrop}
          onPaste={starterImages.handlePaste}
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
          className="w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 pt-3 pb-3 shadow-xs transition-colors duration-200"
        >
          <DiscussionImageAttachmentsBar
            fileInputRef={starterImageInputRef}
            fileInputTestId="discussion-image-file-input"
            items={starterImages.items}
            error={starterImages.error}
            isDragOver={starterImages.isDragOver}
            disabled={isSubmitting}
            onFileInputChange={starterImages.handleFileInputChange}
            onRemoveItem={starterImages.removeItem}
            onDismissError={starterImages.dismissError}
          />
          <PastedDocumentCardsStrip
            items={starterPastedDocs.items}
            disabled={isSubmitting}
            onRemoveItem={starterPastedDocs.removeItem}
            onExpandItemToTextField={(doc) => {
              onChangeGoal(mergeExpandedAttachmentIntoDraft(goal, doc.content));
              starterPastedDocs.removeItem(doc.id);
            }}
          />
          {attachedSkillIds.length > 0 ? (
            <div data-testid="discussion-attached-skills" className="mb-2 flex flex-wrap items-center gap-1.5">
              {attachedSkillIds.map((skillId) => (
                <span
                  key={skillId}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--debate-ink)]"
                >
                  <SkillsLayersIcon className="size-3 shrink-0 text-[var(--debate-muted)]" />
                  <span>${skillId}</span>
                  <button
                    type="button"
                    aria-label={t('discussionRoom.composer.removeSkill', { id: skillId })}
                    onClick={() => { onRemoveSkillId(skillId); }}
                    className="rounded-full p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                  >
                    <CloseIcon className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <label htmlFor="discussion-goal" className="sr-only">
            {t('discussionRoom.composer.goalLabel')}
          </label>
          <textarea
            id="discussion-goal"
            ref={goalInputRef}
            required={starterImages.items.length === 0 && starterPastedDocs.items.length === 0}
            rows={3}
            placeholder={t('discussionRoom.composer.goalPlaceholder')}
            value={goal}
            onKeyDown={onKeyDown}
            onPaste={(event) => {
              starterImages.handlePaste(event);
              starterPastedDocs.handleTextPaste(event);
            }}
            onChange={(event) => { onChangeGoal(event.target.value); }}
            className="w-full resize-none bg-transparent px-1 py-1 text-sm leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--debate-border)]/70 pt-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                data-testid="discussion-skill-picker-button"
                aria-expanded={skillPopoverOpen}
                onClick={onToggleSkillPopover}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-1 text-xs font-medium text-[var(--debate-ink)] transition-colors duration-150 hover:bg-[var(--secondary)]"
              >
                <SkillsLayersIcon className="size-3.5 text-[var(--debate-muted)]" />
                <span>
                  {attachedSkillIds.length > 0
                    ? t('discussionRoom.composer.skillsWithCount', { count: attachedSkillIds.length })
                    : t('discussionRoom.composer.skills')}
                </span>
              </button>

              <button
                type="button"
                data-testid="discussion-image-picker-button"
                disabled={isSubmitting}
                onClick={starterImages.openFilePicker}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-1 text-xs font-medium text-[var(--debate-ink)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-45"
              >
                <ImageIcon className="size-3.5 text-[var(--debate-muted)]" />
                <span>
                  {starterImages.items.length > 0
                    ? t('discussionRoom.composer.imagesWithCount', { count: starterImages.items.length })
                    : t('discussionRoom.composer.images')}
                </span>
              </button>

              <UiMockupPillToggle
                active={enableUiMockups}
                onToggle={onToggleUiMockups}
                testId="discussion-composer-ui-mockup-toggle"
                labelKey="discussionRoom.composer.uiMockups"
                titleKey="discussionRoom.composer.uiMockupsTitle"
                disabled={isSubmitting}
              />

              <span
                role="status"
                aria-live="polite"
                className={`min-w-0 truncate text-xs ${hasBlockedSeats ? 'font-medium text-[var(--error)]' : 'text-[var(--debate-muted)]'}`}
              >
                {statusLineText}
              </span>
            </div>

            <button
              type="submit"
              className={`${TW_BTN_PRIMARY} shrink-0 px-4 py-1.5`}
              disabled={!canStart}
            >
              <span>{t('discussionRoom.composer.start')}</span>
              <ArrowRightIcon className="size-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
