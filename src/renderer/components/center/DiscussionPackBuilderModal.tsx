import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import { CloseIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { DiscussionPackBuilderPanel } from './DiscussionPackBuilderPanel';
import type { DiscussionPackBuilderDraft } from './discussionPackSerializer';

export interface DiscussionPackBuilderModalProps {
  readonly draft: DiscussionPackBuilderDraft | null;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onSave: (request: UpsertDiscussionPersonaRequest) => Promise<void>;
  readonly onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** A customizable select's open picker handles Escape itself; the dialog must not close underneath it. */
function isOpenSelectPicker(target: EventTarget): boolean {
  if (!(target instanceof HTMLSelectElement)) return false;
  // Engines without `:open` render the OS picker, which never forwards Escape to the page.
  const supportsOpen = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('selector(:open)');
  return supportsOpen && target.matches(':open');
}

/** Keeps Tab / Shift+Tab cycling inside the dialog panel (aria-modal alone does not stop focus escaping). */
function trapTabFocus(event: ReactKeyboardEvent<HTMLDivElement>, panel: HTMLElement): void {
  const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (first === undefined || last === undefined) return;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === panel)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

/** Modal host for creating, editing, or cloning a Discussion Pack directly from `새 토론 구성`. */
export function DiscussionPackBuilderModal({
  draft,
  personas,
  profiles,
  moderatorPrompts,
  availableSkills,
  skillPackages,
  availabilityMap,
  onSave,
  onClose,
}: DiscussionPackBuilderModalProps): ReactElement | null {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const isOpen = draft !== null;
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    // Move focus into the dialog and give it back to the opener when the dialog closes.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    return () => {
      opener?.focus();
    };
  }, [isOpen]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      // Inner controls (search clear, armed delete, open select picker) consume Escape first.
      if (event.defaultPrevented || isOpenSelectPicker(event.target)) return;
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'Tab' && panelRef.current !== null) {
      trapTabFocus(event, panelRef.current);
    }
  };

  if (draft === null) {
    return null;
  }

  const title =
    draft.mode === 'edit'
      ? t('discussionSetup.packModal.titleEdit')
      : draft.mode === 'clone'
        ? t('discussionSetup.packModal.titleClone')
        : t('discussionSetup.packModal.titleCreate');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="discussion-pack-builder-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      onKeyDown={handleKeyDown}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--card-border)] bg-[var(--background)] shadow-[var(--shadow-modal)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--card-border)] px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
            <p className="text-[11px] text-[var(--muted-foreground)]">{t('discussionSetup.packModal.subtitle')}</p>
          </div>
          <button
            type="button"
            aria-label={t('discussionSetup.packModal.close')}
            onClick={onClose}
            className="cursor-pointer rounded-full p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>

        <div className="codex-scroll flex-1 overflow-y-auto p-5 [--pack-save-inset:1.25rem]">
          <DiscussionPackBuilderPanel
            key={`${draft.mode}:${draft.id}`}
            initialDraft={draft}
            personas={personas}
            profiles={profiles}
            moderatorPrompts={moderatorPrompts}
            availableSkills={availableSkills}
            skillPackages={skillPackages}
            availabilityMap={availabilityMap}
            onSave={onSave}
            onCancel={onClose}
            onSavedSuccess={() => {
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
