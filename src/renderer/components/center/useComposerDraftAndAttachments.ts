import {
  useEffect,
  useState,
  type KeyboardEvent,
  type RefObject,
  type SubmitEvent,
} from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { SkillPackageItem } from '../../api/types';
import type { ConsoleMediaUploader } from '../common/imageAttachments';
import { formatChatPromptWithUiMockupDirective } from '../common/uiMockupUtils';
import type { ComposerSlashAction, WorkspaceSkillView } from '../types/uiModels';
import {
  EMPTY_ACCEPTANCE_CRITERIA_DRAFT,
  evaluateAcceptanceDraft,
  withLaunchAcceptanceMeta,
  type AcceptanceCriteriaDraft,
} from './acceptanceCriteriaDraft';
import {
  COMPOSER_ATTACH_DOCUMENT_ACTION_ID,
  hasComposerSubmittableContent,
  submitComposerWithAttachments,
  useComposerDocumentAttachments,
  type ComposerSubmitMeta,
} from './composerDocumentAttachments';
import type { ComposerExecutionMode } from './composerTypes';
import {
  useAutopilotPreflightGate,
  type AutopilotPreflightGateController,
  type EvaluatePreflightCoverageFn,
} from './useAutopilotPreflightGate';

export interface TriggerMatch {
  readonly prefix: '$' | '/';
  readonly query: string;
  readonly startIndex: number;
}

export type PopoverOption =
  | { readonly kind: 'package'; readonly value: string; readonly pkg: SkillPackageItem }
  | { readonly kind: 'skill'; readonly value: string; readonly skill: WorkspaceSkillView }
  | { readonly kind: 'action'; readonly value: string; readonly action: ComposerSlashAction };

/** Slash actions with labels resolved for the active UI language. */
function buildSlashActions(t: TFunction): readonly ComposerSlashAction[] {
  return [
    {
      id: COMPOSER_ATTACH_DOCUMENT_ACTION_ID,
      command: 'attach',
      label: t('composer.actions.attachLabel'),
      description: t('composer.actions.attachDescription'),
    },
    { id: 'action:plan', command: 'plan', label: '/plan (/dag)', description: t('composer.actions.planDescription') },
    { id: 'action:clear', command: 'clear', label: '/clear', description: t('composer.actions.clearDescription') },
  ];
}

function detectTrigger(text: string): TriggerMatch | null {
  const match = /(?:^|\s)([$])([^\s]*)$|(?:^|\s)(\/)([^\s]*)$/.exec(text);
  if (match === null) {
    return null;
  }
  const fullMatch = match[0];
  const leadingWhitespaceOffset =
    fullMatch.startsWith(' ') || fullMatch.startsWith('\n') || fullMatch.startsWith('\t') ? 1 : 0;
  const startIndex = match.index + leadingWhitespaceOffset;
  if (match[1] === '$') {
    return { prefix: '$', query: match[2] ?? '', startIndex };
  }
  if (match[3] === '/') {
    return { prefix: '/', query: match[4] ?? '', startIndex };
  }
  return null;
}

function matchesQuery(fields: readonly string[], filterQuery: string): boolean {
  if (filterQuery.length === 0) {
    return true;
  }
  return fields.some((field) => field.toLowerCase().includes(filterQuery));
}

function filterPopoverOptions(
  skillPackages: readonly SkillPackageItem[],
  skills: readonly WorkspaceSkillView[],
  t: TFunction,
  filterQuery: string,
): {
  readonly matchingPackages: readonly SkillPackageItem[];
  readonly matchingSkills: readonly WorkspaceSkillView[];
  readonly matchingActions: readonly ComposerSlashAction[];
  readonly orderedOptions: readonly PopoverOption[];
} {
  const matchingPackages = skillPackages.filter((pkg) =>
    matchesQuery([pkg.packageId, pkg.displayName, pkg.description], filterQuery),
  );
  const matchingSkills = skills.filter((skill) =>
    matchesQuery([skill.id, skill.name, skill.description], filterQuery),
  );
  const matchingActions = buildSlashActions(t).filter((action) =>
    matchesQuery([action.command, action.description], filterQuery),
  );
  const orderedOptions: readonly PopoverOption[] = [
    ...matchingPackages.map(
      (pkg): PopoverOption => ({ kind: 'package', value: `package:${pkg.packageId}`, pkg }),
    ),
    ...matchingSkills.map(
      (skill): PopoverOption => ({ kind: 'skill', value: `skill:${skill.id}`, skill }),
    ),
    ...matchingActions.map(
      (action): PopoverOption => ({ kind: 'action', value: action.id, action }),
    ),
  ];
  return { matchingPackages, matchingSkills, matchingActions, orderedOptions };
}

function scrollActivePopoverItemIntoView(container: HTMLDivElement): void {
  const listEl = container.querySelector<HTMLElement>('[cmdk-list]');
  const activeItem = container.querySelector<HTMLElement>('[data-popover-active="true"]');
  if (activeItem === null) {
    return;
  }
  if (listEl !== null && listEl.clientHeight > 0) {
    const listRect = listEl.getBoundingClientRect();
    const itemRect = activeItem.getBoundingClientRect();
    if (itemRect.bottom > listRect.bottom) {
      listEl.scrollTop += itemRect.bottom - listRect.bottom + 8;
    } else if (itemRect.top < listRect.top) {
      listEl.scrollTop = Math.max(0, listEl.scrollTop - (listRect.top - itemRect.top + 8));
    }
  } else if (typeof activeItem.scrollIntoView === 'function') {
    activeItem.scrollIntoView({ block: 'nearest' });
  }
}

function stepPopoverOptionValue(
  orderedOptions: readonly PopoverOption[],
  activeValue: string,
  delta: 1 | -1,
): string | undefined {
  const currentIndex = orderedOptions.findIndex((opt) => opt.value === activeValue);
  const fallbackIndex = delta === 1 ? 0 : orderedOptions.length - 1;
  const nextIndex =
    currentIndex >= 0
      ? (currentIndex + delta + orderedOptions.length) % orderedOptions.length
      : fallbackIndex;
  return orderedOptions.at(nextIndex)?.value;
}

function createChatUiMockupSubmitCallback(
  executionMode: ComposerExecutionMode,
  enableUiMockups: boolean,
  draftText: string,
  onSubmitPrompt: (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>,
): (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void> {
  if (executionMode !== 'chat' || !enableUiMockups) {
    return onSubmitPrompt;
  }
  return async (overridePromptText?: string, meta?: ComposerSubmitMeta): Promise<void> => {
    const decorated = formatChatPromptWithUiMockupDirective(overridePromptText ?? draftText);
    if (meta !== undefined) {
      await onSubmitPrompt(decorated, meta);
    } else {
      await onSubmitPrompt(decorated);
    }
  };
}

function canSubmitComposerPrompt(params: {
  readonly catalogLoaded: boolean;
  readonly mutationsLocked: boolean;
  readonly isSubmitting: boolean;
  readonly allowedModelCount: number;
  readonly hasContent: boolean;
  readonly launchOptionsInvalid: boolean;
}): boolean {
  if (!params.catalogLoaded || params.mutationsLocked || params.isSubmitting || !params.hasContent) {
    return false;
  }
  return params.allowedModelCount > 0 && !params.launchOptionsInvalid;
}

function usePopoverDismissListeners(
  manualOpen: boolean,
  popoverContainerRef: RefObject<HTMLDivElement | null>,
  plusButtonRef: RefObject<HTMLButtonElement | null>,
  onClose: () => void,
): void {
  useEffect(() => {
    if (!manualOpen) {
      return;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const insidePopover = popoverContainerRef.current?.contains(target) ?? false;
      const onToggleButton = plusButtonRef.current?.contains(target) ?? false;
      if (!insidePopover && !onToggleButton) {
        onClose();
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [manualOpen, onClose, plusButtonRef, popoverContainerRef]);
}

function useComposerPopoverController(params: {
  readonly draftText: string;
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly popoverContainerRef: RefObject<HTMLDivElement | null>;
  readonly plusButtonRef: RefObject<HTMLButtonElement | null>;
  readonly onChangeDraftText: (nextText: string) => void;
  readonly onAttachSkill: (skillId: string) => void;
  readonly onRunSlashAction: (actionId: string) => void;
  readonly handleSlashActionOrForward: (actionId: string, forward: (id: string) => void) => void;
}) {
  const { t } = useTranslation();
  const [manualOpen, setManualOpen] = useState(false);
  const [dismissedForText, setDismissedForText] = useState<string | null>(null);
  const [selectedValue, setSelectedValue] = useState<string>('');

  usePopoverDismissListeners(manualOpen, params.popoverContainerRef, params.plusButtonRef, () => {
    setManualOpen(false);
  });

  const trigger = detectTrigger(params.draftText);
  const popoverOpen =
    manualOpen || (trigger !== null && dismissedForText !== params.draftText);
  const filterQuery = trigger !== null ? trigger.query.trim().toLowerCase() : '';
  const filtered = filterPopoverOptions(params.skillPackages, params.skills, t, filterQuery);
  const activeValue = filtered.orderedOptions.some((opt) => opt.value === selectedValue)
    ? selectedValue
    : (filtered.orderedOptions.at(0)?.value ?? '');

  useEffect(() => {
    if (!popoverOpen || params.popoverContainerRef.current === null || activeValue.length === 0) {
      return;
    }
    scrollActivePopoverItemIntoView(params.popoverContainerRef.current);
  }, [activeValue, params.popoverContainerRef, popoverOpen]);

  const closeAndStripTrigger = (): void => {
    setManualOpen(false);
    if (trigger !== null) {
      const stripped = params.draftText.slice(0, trigger.startIndex).trimEnd();
      params.onChangeDraftText(stripped.length > 0 ? `${stripped} ` : '');
      setDismissedForText(null);
    } else {
      setDismissedForText(params.draftText);
    }
    params.inputRef.current?.focus();
  };

  const handleSelectPackage = (pkg: SkillPackageItem): void => {
    for (const sid of pkg.skillIds) params.onAttachSkill(sid);
    closeAndStripTrigger();
  };

  const handleSelectSkill = (skillId: string): void => {
    params.onAttachSkill(skillId);
    closeAndStripTrigger();
  };

  const handleSelectAction = (actionId: string): void => {
    closeAndStripTrigger();
    params.handleSlashActionOrForward(actionId, params.onRunSlashAction);
  };

  const selectChosenOption = (option: PopoverOption): void => {
    if (option.kind === 'package') {
      handleSelectPackage(option.pkg);
    } else if (option.kind === 'skill') {
      handleSelectSkill(option.skill.id);
    } else {
      handleSelectAction(option.action.id);
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (!popoverOpen) {
      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setManualOpen(false);
      setDismissedForText(params.draftText);
      return;
    }
    if (filtered.orderedOptions.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const nextValue = stepPopoverOptionValue(
        filtered.orderedOptions,
        activeValue,
        event.key === 'ArrowDown' ? 1 : -1,
      );
      if (nextValue !== undefined) setSelectedValue(nextValue);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const chosen =
        filtered.orderedOptions.find((opt) => opt.value === activeValue) ??
        filtered.orderedOptions.at(0);
      if (chosen !== undefined) selectChosenOption(chosen);
    }
  };

  return {
    popoverOpen,
    trigger,
    activeValue,
    ...filtered,
    setManualOpen,
    setDismissedForText,
    setSelectedValue,
    handleSelectPackage,
    handleSelectSkill,
    handleSelectAction,
    handleInputKeyDown,
  };
}

export interface UseComposerDraftAndAttachmentsParams {
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly documentFileInputRef: RefObject<HTMLInputElement | null>;
  readonly popoverContainerRef: RefObject<HTMLDivElement | null>;
  readonly plusButtonRef: RefObject<HTMLButtonElement | null>;
  readonly draftText: string;
  readonly executionMode: ComposerExecutionMode;
  readonly effectiveUiMockups: boolean;
  readonly equippedSkillIds: readonly string[];
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly catalogLoaded: boolean;
  readonly hasModelMode: boolean;
  readonly allowedModelCount: number;
  readonly mutationsLocked: boolean;
  readonly isSubmitting: boolean;
  readonly onChangeDraftText: (nextText: string) => void;
  readonly onAttachSkill: (skillId: string) => void;
  readonly onRunSlashAction: (actionId: string) => void;
  readonly onUploadMedia: ConsoleMediaUploader | undefined;
  readonly onSubmitPrompt: (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>;
  readonly onEvaluatePreflightCoverage: EvaluatePreflightCoverageFn | undefined;
}

export interface ComposerDraftAndAttachmentsController {
  readonly popover: ReturnType<typeof useComposerPopoverController>;
  readonly documentAttachments: ReturnType<typeof useComposerDocumentAttachments>;
  readonly acceptanceDraft: AcceptanceCriteriaDraft;
  readonly setAcceptanceDraft: (draft: AcceptanceCriteriaDraft) => void;
  readonly preflight: AutopilotPreflightGateController;
  readonly canSubmit: boolean;
  readonly dispatchCurrentPrompt: (
    launchAcceptanceOverride?: Parameters<typeof withLaunchAcceptanceMeta>[1],
  ) => Promise<void>;
  readonly handleSubmit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}

/** Manages FloatingComposer draft triggers, skill popover navigation, attachments, acceptance, and submit flow. */
export function useComposerDraftAndAttachments(
  params: UseComposerDraftAndAttachmentsParams,
): ComposerDraftAndAttachmentsController {
  const documentAttachments = useComposerDocumentAttachments(
    params.mutationsLocked || params.isSubmitting,
    params.documentFileInputRef,
  );
  const popover = useComposerPopoverController({
    draftText: params.draftText,
    skills: params.skills,
    skillPackages: params.skillPackages,
    inputRef: params.inputRef,
    popoverContainerRef: params.popoverContainerRef,
    plusButtonRef: params.plusButtonRef,
    onChangeDraftText: params.onChangeDraftText,
    onAttachSkill: params.onAttachSkill,
    onRunSlashAction: params.onRunSlashAction,
    handleSlashActionOrForward: documentAttachments.handleSlashActionOrForward,
  });

  const [acceptanceDraft, setAcceptanceDraft] = useState(EMPTY_ACCEPTANCE_CRITERIA_DRAFT);
  const acceptanceResolution = evaluateAcceptanceDraft(acceptanceDraft).resolution;
  const acceptanceBlocksSubmit =
    params.executionMode === 'dag' && acceptanceResolution.kind === 'invalid';
  const preflight = useAutopilotPreflightGate({
    executionMode: params.executionMode,
    onEvaluatePreflightCoverage: params.onEvaluatePreflightCoverage,
    onApplyCompiledAcceptance: setAcceptanceDraft,
    captureBaseline: acceptanceDraft.captureBaseline,
  });

  const dispatchCurrentPrompt = async (
    launchAcceptanceOverride?: Parameters<typeof withLaunchAcceptanceMeta>[1],
  ): Promise<void> => {
    await submitComposerWithAttachments(
      params.draftText,
      documentAttachments,
      withLaunchAcceptanceMeta(
        createChatUiMockupSubmitCallback(
          params.executionMode,
          params.effectiveUiMockups,
          params.draftText,
          params.onSubmitPrompt,
        ),
        launchAcceptanceOverride,
        () => {
          setAcceptanceDraft(EMPTY_ACCEPTANCE_CRITERIA_DRAFT);
        },
      ),
      params.onUploadMedia,
    );
  };

  const hasContent = hasComposerSubmittableContent(
    params.draftText,
    params.equippedSkillIds,
    documentAttachments.items,
    documentAttachments.images,
  );

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const modelBlocked = params.hasModelMode && params.allowedModelCount === 0;
    if (!params.catalogLoaded || params.mutationsLocked || params.isSubmitting || modelBlocked) {
      return;
    }
    if (!hasContent || acceptanceBlocksSubmit) {
      return;
    }
    popover.setManualOpen(false);
    await preflight.evaluateOrDispatch({
      executionMode: params.executionMode,
      goalPrompt: params.draftText,
      acceptanceDraft,
      onDispatchPrompt: dispatchCurrentPrompt,
    });
  };

  const canSubmit = canSubmitComposerPrompt({
    catalogLoaded: params.catalogLoaded,
    mutationsLocked: params.mutationsLocked,
    isSubmitting: params.isSubmitting,
    allowedModelCount: params.allowedModelCount,
    hasContent,
    launchOptionsInvalid: acceptanceBlocksSubmit,
  });

  return {
    popover,
    documentAttachments,
    acceptanceDraft,
    setAcceptanceDraft,
    preflight,
    canSubmit,
    dispatchCurrentPrompt,
    handleSubmit,
  };
}
