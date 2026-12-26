import {
  memo,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
  type SubmitEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { CloseIcon, FolderClosedIcon } from '../icons/MonolineIcons';
import {
  findDuplicateProject,
  inferProjectDisplayName,
  type ExistingProjectSummary,
  type ProjectDuplicateMatch,
} from './projectUniqueness';

export interface CreateProjectModalProps {
  readonly open: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly existingProjects?: readonly ExistingProjectSummary[] | undefined;
  readonly nativePickerAvailable?: boolean | undefined;
  readonly onPickDirectory: () => Promise<string | null>;
  readonly onSelectExistingProject?: ((workspaceId: string) => void) | undefined;
  readonly onSubmit: (input: { readonly displayName: string; readonly hostPath: string }) => Promise<void>;
  readonly onClose: () => void;
}

function resolveProjectName(displayName: string, effectivePath: string | null): string {
  const trimmedName = displayName.trim();
  if (trimmedName.length > 0) {
    return trimmedName;
  }
  if (effectivePath !== null) {
    const inferred = inferProjectDisplayName(effectivePath);
    if (inferred.length > 0) {
      return inferred;
    }
  }
  return '';
}

function formatErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function findProjectDuplicate(
  existingProjects: readonly ExistingProjectSummary[],
  effectivePath: string | null,
  resolvedName: string,
): ProjectDuplicateMatch | null {
  if (effectivePath === null && resolvedName.length === 0) {
    return null;
  }
  return findDuplicateProject(existingProjects, {
    displayName: resolvedName,
    hostPath: effectivePath ?? '',
  });
}

function CreateProjectPathCard({
  pathInputRef,
  nativePickerAvailable,
  isSubmitting,
  hasEffectivePath,
  manualPathInput,
  onPick,
  onChangePath,
}: {
  readonly pathInputRef: RefObject<HTMLInputElement | null>;
  readonly nativePickerAvailable: boolean;
  readonly isSubmitting: boolean;
  readonly hasEffectivePath: boolean;
  readonly manualPathInput: string;
  readonly onPick: () => void;
  readonly onChangePath: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs text-[var(--muted-foreground)]">
          <strong className="text-[var(--foreground)]">{t('projects.create.thisComputer')}</strong>
          {t('projects.create.pickRealPath')}
        </div>
        {nativePickerAvailable ? (
          <button
            type="button"
            onClick={onPick}
            disabled={isSubmitting}
            className="px-3 py-1 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-xs font-medium text-[var(--foreground)] shrink-0 transition-colors duration-150"
          >
            {t(hasEffectivePath ? 'projects.create.changeFolder' : 'projects.create.pickFolder')}
          </button>
        ) : (
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {t('projects.create.manualPath')}
          </span>
        )}
      </div>

      <input
        ref={pathInputRef}
        type="text"
        value={manualPathInput}
        onChange={(event) => {
          onChangePath(event.target.value);
        }}
        placeholder="/Users/username/project-folder"
        aria-label={t('projects.create.pathLabel')}
        className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none focus:border-[var(--foreground)]"
      />
    </div>
  );
}

function CreateProjectErrorAlert({
  visibleError,
  duplicateMatch,
  onSelectExistingProject,
  onOpenExisting,
}: {
  readonly visibleError: string;
  readonly duplicateMatch: ProjectDuplicateMatch | null;
  readonly onSelectExistingProject?: ((workspaceId: string) => void) | undefined;
  readonly onOpenExisting: (workspaceId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      data-testid={duplicateMatch !== null ? 'create-project-duplicate-error' : 'create-project-error'}
      className="px-3 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)] space-y-2"
    >
      <div>{visibleError}</div>
      {duplicateMatch !== null && onSelectExistingProject !== undefined ? (
        <button
          type="button"
          data-testid="create-project-open-existing-btn"
          onClick={() => {
            onOpenExisting(duplicateMatch.existing.workspaceId);
          }}
          className="px-3 py-1 rounded-full border border-[var(--error)]/40 bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150"
        >
          {t('projects.create.openExisting', { name: duplicateMatch.existing.displayName })}
        </button>
      ) : null}
    </div>
  );
}

function useEscapeToClose(open: boolean, isSubmitting: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isSubmitting, onClose]);
}

/** Codex "+ 프로젝트 만들기" modal supporting native Electron picker, direct path entry, and duplicate prevention. */
function CreateProjectModalImpl({
  open,
  isSubmitting,
  errorMessage,
  existingProjects = [],
  nativePickerAvailable = true,
  onPickDirectory,
  onSelectExistingProject,
  onSubmit,
  onClose,
}: CreateProjectModalProps): ReactElement | null {
  const { t } = useTranslation();
  const [displayName, setDisplayName] = useState('');
  const [isCustomName, setIsCustomName] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [manualPathInput, setManualPathInput] = useState('');
  const [pickerError, setPickerError] = useState<string | null>(null);
  const pathInputRef = useRef<HTMLInputElement | null>(null);

  useEscapeToClose(open, isSubmitting, onClose);
  if (!open) {
    return null;
  }

  const resetLocalFields = (): void => {
    setDisplayName('');
    setIsCustomName(false);
    setSelectedPath(null);
    setManualPathInput('');
    setPickerError(null);
  };

  const handleClose = (): void => {
    resetLocalFields();
    onClose();
  };

  const applySelectedPath = (nextPath: string): void => {
    const normalized = nextPath.trim();
    setManualPathInput(nextPath);
    if (normalized.length === 0) {
      setSelectedPath(null);
      if (!isCustomName) {
        setDisplayName('');
      }
      return;
    }
    setSelectedPath(normalized);
    setPickerError(null);
    if (!isCustomName) {
      setDisplayName(inferProjectDisplayName(normalized));
    }
  };

  const handlePick = async (): Promise<void> => {
    setPickerError(null);
    if (!nativePickerAvailable) {
      pathInputRef.current?.focus();
      return;
    }
    try {
      const picked = await onPickDirectory();
      if (picked !== null) {
        applySelectedPath(picked);
      }
    } catch (error: unknown) {
      setPickerError(formatErrorMessage(error, t('projects.create.pickerFailed')));
    }
  };

  const trimmedManualPath = manualPathInput.trim();
  const effectivePath = selectedPath ?? (trimmedManualPath.length > 0 ? trimmedManualPath : null);
  const resolvedName = resolveProjectName(displayName, effectivePath);
  const duplicateMatch = findProjectDuplicate(existingProjects, effectivePath, resolvedName);
  const visibleError = duplicateMatch?.message ?? errorMessage ?? pickerError;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (effectivePath === null) {
      setPickerError(t('projects.create.pathRequired'));
      return;
    }
    if (duplicateMatch !== null) {
      setPickerError(duplicateMatch.message);
      return;
    }
    try {
      await onSubmit({
        displayName: resolvedName.length > 0 ? resolvedName : 'workspace',
        hostPath: effectivePath,
      });
      resetLocalFields();
    } catch (error: unknown) {
      setPickerError(formatErrorMessage(error, t('projects.create.registerFailed')));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          handleClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-modal-title"
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 id="create-project-modal-title" className="text-sm font-semibold text-[var(--foreground)]">
            {t('projects.create.title')}
          </h3>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label={t('projects.create.close')}
            className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3.5">
          <div className="flex items-center rounded-xl border border-[var(--foreground)] bg-[var(--background)] overflow-hidden">
            <span className="px-3.5 py-2.5 border-r border-[var(--card-border)] text-[var(--muted-foreground)]">
              <FolderClosedIcon className="w-4 h-4" />
            </span>
            <input
              type="text"
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                setIsCustomName(event.target.value.trim().length > 0);
                setPickerError(null);
              }}
              placeholder={t('projects.create.nameLabel')}
              aria-label={t('projects.create.nameLabel')}
              className="flex-1 px-3 py-2.5 bg-transparent text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
            />
          </div>

          <CreateProjectPathCard
            pathInputRef={pathInputRef}
            nativePickerAvailable={nativePickerAvailable}
            isSubmitting={isSubmitting}
            hasEffectivePath={effectivePath !== null}
            manualPathInput={manualPathInput}
            onPick={() => {
              void handlePick();
            }}
            onChangePath={applySelectedPath}
          />

          {visibleError !== null ? (
            <CreateProjectErrorAlert
              visibleError={visibleError}
              duplicateMatch={duplicateMatch}
              onSelectExistingProject={onSelectExistingProject}
              onOpenExisting={(workspaceId) => {
                resetLocalFields();
                onSelectExistingProject?.(workspaceId);
                onClose();
              }}
            />
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-3.5 py-1.5 rounded-full text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition-colors duration-150"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || effectivePath === null || duplicateMatch !== null}
              className="px-4 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-45 hover:opacity-90 transition-opacity duration-150"
            >
              {t(isSubmitting ? 'projects.create.submitting' : 'projects.create.title')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export const CreateProjectModal = memo(CreateProjectModalImpl);
