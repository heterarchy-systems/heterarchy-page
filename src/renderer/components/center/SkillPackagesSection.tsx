import type { ReactElement } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { ClientSkillItem, SkillPackageItem } from '../../api/types';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  PackageBoxIcon,
  PlusIcon,
} from '../icons/MonolineIcons';
import { SkillDirectoryRow } from './SkillDirectoryRow';

const CORE_SKILL_PACKAGE_NAME = '$code_core_skills';

export function ClientSkillsAccordion({
  testId,
  title,
  emptyLabel,
  icon,
  open,
  items,
  onToggleOpen,
}: {
  readonly testId: string;
  readonly title: string;
  readonly emptyLabel: string;
  readonly icon: ReactElement;
  readonly open: boolean;
  readonly items: readonly ClientSkillItem[];
  readonly onToggleOpen: () => void;
}): ReactElement {
  return (
    <div
      data-testid={testId}
      className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggleOpen}
        className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-[var(--sidebar)] ${TW_FOCUS_RING}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--foreground)]">
            {icon}
          </div>
          <span className="text-sm font-semibold text-[var(--foreground)]">{title}</span>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
            {items.length}
          </span>
        </div>
        <ChevronDownIcon
          className={
            open
              ? 'h-4 w-4 shrink-0 text-[var(--muted-foreground)] transition-transform duration-150'
              : 'h-4 w-4 shrink-0 -rotate-90 text-[var(--muted-foreground)] transition-transform duration-150'
          }
        />
      </button>

      {open ? (
        <div className="border-t border-[var(--card-border)] bg-[var(--background)]">
          {items.length === 0 ? (
            <div className="p-5 text-center text-xs text-[var(--muted-foreground)]">
              {emptyLabel}
            </div>
          ) : (
            <div className="divide-y divide-[var(--card-border)]">
              {items.map((skill) => (
                <SkillDirectoryRow
                  key={`${testId}-${skill.id}`}
                  id={skill.id}
                  name={skill.name}
                  description={skill.description}
                  sourcePath={skill.sourcePath}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export interface SkillPackagesGridProps {
  readonly packages: readonly SkillPackageItem[];
  readonly equippedSkillIds: readonly string[];
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly onCreateNew: () => void;
  readonly onApply: (pkg: SkillPackageItem) => void;
  readonly onEdit: (pkg: SkillPackageItem) => void;
  readonly onDelete: (packageId: string) => void;
  readonly onRemoveSkill: (pkg: SkillPackageItem, skillId: string) => void;
}

export function SkillPackagesGrid({
  packages,
  equippedSkillIds,
  canEdit,
  canDelete,
  onCreateNew,
  onApply,
  onEdit,
  onDelete,
  onRemoveSkill,
}: SkillPackagesGridProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-3" data-testid="skill-packages-section">
      <div className="flex items-center gap-2">
        <PackageBoxIcon className="h-4 w-4 text-[var(--foreground)]" />
        <h3 className="text-xs font-semibold text-[var(--foreground)]">
          <Trans
            i18nKey="admin.skills.packagesHeading"
            values={{ name: CORE_SKILL_PACKAGE_NAME }}
            components={{ code: <code className="font-mono" /> }}
          />
        </h3>
      </div>

      {packages.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 text-center">
          <p className="text-xs text-[var(--muted-foreground)]">{t('admin.skills.noPackages')}</p>
          <button
            type="button"
            onClick={onCreateNew}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--foreground)] px-3 py-1.5 text-xs font-medium text-[var(--background)] ${TW_FOCUS_RING}`}
          >
            <PlusIcon className="h-3.5 w-3.5" />
            <span>{t('admin.skills.createPackage')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {packages.map((pkg) => {
            const allActive =
              pkg.skillIds.length > 0 &&
              pkg.skillIds.every((sid) => equippedSkillIds.includes(sid));
            return (
              <div
                key={pkg.packageId}
                data-testid={`skill-package-${pkg.packageId}`}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--foreground)]">
                      ${pkg.packageId}
                    </span>
                    <span className="text-xs font-medium text-[var(--muted-foreground)]">
                      {t('admin.skills.bundledCount', { n: pkg.skillIds.length })}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--foreground)]">
                    {pkg.displayName}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {pkg.description}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {pkg.skillIds.map((sid) => (
                      <span
                        key={sid}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] py-0.5 pr-1 pl-2 font-mono text-[11px] text-[var(--foreground)]"
                      >
                        <span>${sid}</span>
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveSkill(pkg, sid);
                            }}
                            title={t('admin.skills.removeSkillTitle', {
                              pkg: pkg.packageId,
                              skill: sid,
                            })}
                            aria-label={t('admin.skills.removeSkillAria', {
                              pkg: pkg.packageId,
                              skill: sid,
                            })}
                            className="cursor-pointer rounded-lg p-0.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--error)]"
                          >
                            <CloseIcon className="h-2.5 w-2.5" />
                          </button>
                        ) : null}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onApply(pkg);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-opacity duration-150 ${TW_FOCUS_RING} ${
                      allActive
                        ? 'bg-[var(--success)] text-[var(--primary-foreground)]'
                        : 'bg-[var(--foreground)] text-[var(--background)] hover:opacity-90'
                    }`}
                  >
                    {allActive ? (
                      <>
                        <CheckIcon className="h-3.5 w-3.5" />
                        <span>{t('admin.skills.packageApplied', { pkg: pkg.packageId })}</span>
                      </>
                    ) : (
                      <>
                        <PlusIcon className="h-3.5 w-3.5" />
                        <span>{t('admin.skills.usePackage', { pkg: pkg.packageId })}</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onEdit(pkg);
                      }}
                      aria-label={t('admin.skills.editAria', { pkg: pkg.packageId })}
                      className={`cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1 text-xs text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
                    >
                      {t('admin.skills.edit')}
                    </button>
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(pkg.packageId);
                        }}
                        aria-label={t('admin.skills.deleteAria', { pkg: pkg.packageId })}
                        className={`cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1 text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--error-soft)] hover:text-[var(--error)] ${TW_FOCUS_RING}`}
                      >
                        {t('admin.skills.delete')}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
