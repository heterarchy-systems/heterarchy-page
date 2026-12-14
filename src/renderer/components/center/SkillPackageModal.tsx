import type { Dispatch, ReactElement, SetStateAction, SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { CloseIcon } from '../icons/MonolineIcons';

export interface SelectableSkillOption {
  readonly id: string;
  readonly clientBadge: string;
}

export interface SkillPackageModalProps {
  readonly open: boolean;
  readonly editingMode: boolean;
  readonly isSaving: boolean;
  readonly pkgIdInput: string;
  readonly pkgNameInput: string;
  readonly pkgDescInput: string;
  readonly selectedSkills: readonly string[];
  readonly selectableSkills: readonly SelectableSkillOption[];
  readonly onChangeId: (value: string) => void;
  readonly onChangeName: (value: string) => void;
  readonly onChangeDesc: (value: string) => void;
  readonly setSelectedSkills: Dispatch<SetStateAction<readonly string[]>>;
  readonly onClose: () => void;
  readonly onSubmit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}

export function SkillPackageModal({
  open,
  editingMode,
  isSaving,
  pkgIdInput,
  pkgNameInput,
  pkgDescInput,
  selectedSkills,
  selectableSkills,
  onChangeId,
  onChangeName,
  onChangeDesc,
  setSelectedSkills,
  onClose,
  onSubmit,
}: SkillPackageModalProps): ReactElement | null {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSaving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-skill-package-title"
        className="w-full max-w-lg space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h3
            id="create-skill-package-title"
            className="text-sm font-semibold text-[var(--foreground)]"
          >
            {editingMode
              ? t('admin.skills.editPackageTitle', { pkg: pkgIdInput })
              : t('admin.skills.createPackageTitle')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('admin.skills.closePackageModal')}
            className={`cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(event) => void onSubmit(event)} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--foreground)]">
              {t('admin.skills.commandLabel')}
            </label>
            <input
              type="text"
              value={pkgIdInput}
              onChange={(event) => {
                onChangeId(event.target.value);
              }}
              placeholder="code_core_skills"
              aria-label={t('admin.skills.commandAria')}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs text-[var(--foreground)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--foreground)]">
              {t('admin.skills.packageTitle')}
            </label>
            <input
              type="text"
              value={pkgNameInput}
              onChange={(event) => {
                onChangeName(event.target.value);
              }}
              placeholder="Core Code & Architecture Pack"
              aria-label={t('admin.skills.packageTitle')}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--foreground)]">
              {t('admin.skills.description')}
            </label>
            <input
              type="text"
              value={pkgDescInput}
              onChange={(event) => {
                onChangeDesc(event.target.value);
              }}
              placeholder={t('admin.skills.descriptionPlaceholder')}
              aria-label={t('admin.skills.descriptionAria')}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[var(--foreground)]">
              {t('admin.skills.chooseSkills', { n: selectedSkills.length })}
            </div>
            <div className="codex-scroll flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2">
              {selectableSkills.map((sk) => {
                const selected = selectedSkills.includes(sk.id);
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => {
                      setSelectedSkills((prev) =>
                        prev.includes(sk.id)
                          ? prev.filter((id) => id !== sk.id)
                          : [...prev, sk.id],
                      );
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-xs ${TW_FOCUS_RING} ${
                      selected
                        ? 'bg-[var(--foreground)] text-[var(--background)]'
                        : 'border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)]'
                    }`}
                  >
                    <span>${sk.id}</span>
                    <span className="text-[11px] opacity-75">[{sk.clientBadge}]</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs text-[var(--muted-foreground)] hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving || pkgIdInput.trim().length === 0 || selectedSkills.length === 0}
              className={`cursor-pointer rounded-full bg-[var(--foreground)] px-4 py-1.5 text-xs font-medium text-[var(--background)] disabled:opacity-45 ${TW_FOCUS_RING}`}
            >
              {isSaving ? t('admin.skills.saving') : t('admin.skills.savePackage')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
