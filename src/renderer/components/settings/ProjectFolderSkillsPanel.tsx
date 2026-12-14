import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillPackageItem } from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import {
  CheckIcon,
  PackageBoxIcon,
  PlusIcon,
  RefreshIcon,
  SkillsLayersIcon,
} from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';

export interface ProjectFolderSkillsPanelProps {
  readonly projectName: string;
  readonly skills: readonly WorkspaceSkillView[];
  readonly equippedSkillIds: readonly string[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly onToggleEquipSkill: (skillId: string) => void;
  readonly onApplySkillPackage: (pkg: SkillPackageItem) => void;
  readonly onRefreshSkills: () => void;
  readonly onOpenSkillsDirectory: () => void;
}

export function ProjectFolderSkillsPanel({
  projectName,
  skills,
  equippedSkillIds,
  skillPackages,
  onToggleEquipSkill,
  onApplySkillPackage,
  onRefreshSkills,
  onOpenSkillsDirectory,
}: ProjectFolderSkillsPanelProps): ReactElement {
  const { t } = useTranslation();
  const folderSkills = skills.filter((skill) => skill.scope === 'workspace');

  return (
    <div data-testid="project-folder-skills-panel" className="space-y-5 text-xs">
      <section className={`${TW_CARD} space-y-4 p-5`}>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <SkillsLayersIcon className="size-4 shrink-0 text-[var(--foreground)]" />
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                {t('projectSettings.skillsHeading', { name: projectName })}
              </h3>
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {folderSkills.length}
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {t('projectSettings.skillsSubtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRefreshSkills}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              <RefreshIcon className="size-3.5" />
              <span>{t('common.refresh')}</span>
            </button>
            <button
              type="button"
              data-testid="project-settings-open-skills-dir-btn"
              onClick={onOpenSkillsDirectory}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              <span>{t('projectSettings.openSkillsDirectory')}</span>
            </button>
          </div>
        </header>

        {folderSkills.length === 0 ? (
          <p
            data-testid="project-folder-skills-empty"
            className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 text-xs text-[var(--muted-foreground)]"
          >
            {t('projectSettings.skillsEmpty')}
          </p>
        ) : (
          <div className="space-y-2">
            {folderSkills.map((skill) => {
              const equipped = equippedSkillIds.includes(skill.id);
              return (
                <div
                  key={skill.id}
                  data-testid={`project-folder-skill-${skill.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--foreground)]">
                        ${skill.id}
                      </span>
                      <span className="text-[var(--muted-foreground)]">{skill.name}</span>
                    </div>
                    {skill.description.length > 0 ? (
                      <p className="truncate text-[11px] text-[var(--muted-foreground)]">
                        {skill.description}
                      </p>
                    ) : null}
                    <p className="truncate font-mono text-[11px] text-[var(--placeholder)]">
                      {skill.relativePath}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`project-folder-skill-toggle-${skill.id}`}
                    aria-pressed={equipped}
                    onClick={() => {
                      onToggleEquipSkill(skill.id);
                    }}
                    className={`${equipped ? TW_BTN_PRIMARY : TW_BTN_SECONDARY} ${TW_FOCUS_RING} shrink-0 cursor-pointer`}
                  >
                    {equipped ? (
                      <>
                        <CheckIcon className="size-3 shrink-0" />
                        <span>{t('projectSettings.skillEquipped')}</span>
                      </>
                    ) : (
                      <>
                        <PlusIcon className="size-3 shrink-0" />
                        <span>{t('projectSettings.skillEquip')}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={`${TW_CARD} space-y-3 p-5`}>
        <div className="flex items-center gap-2">
          <PackageBoxIcon className="size-4 shrink-0 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('projectSettings.packagesHeading')}
          </h3>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {skillPackages.length}
          </span>
        </div>

        {skillPackages.length === 0 ? (
          <p className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 text-xs text-[var(--muted-foreground)]">
            {t('projectSettings.packagesEmpty')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {skillPackages.map((pkg) => {
              const allActive =
                pkg.skillIds.length > 0 &&
                pkg.skillIds.every((sid) => equippedSkillIds.includes(sid));
              return (
                <div
                  key={pkg.packageId}
                  data-testid={`project-folder-package-${pkg.packageId}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--foreground)]">
                        ${pkg.packageId}
                      </span>
                      <span className="text-[11px] text-[var(--muted-foreground)]">
                        {t('admin.skills.bundledCount', { n: pkg.skillIds.length })}
                      </span>
                    </div>
                    <div className="font-semibold text-[var(--foreground)]">{pkg.displayName}</div>
                    {pkg.description.length > 0 ? (
                      <p className="text-[11px] text-[var(--muted-foreground)]">{pkg.description}</p>
                    ) : null}
                  </div>
                  <div>
                    <button
                      type="button"
                      data-testid={`project-folder-package-apply-${pkg.packageId}`}
                      onClick={() => {
                        onApplySkillPackage(pkg);
                      }}
                      className={`${allActive ? TW_BTN_SECONDARY : TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
                    >
                      {allActive ? (
                        <>
                          <CheckIcon className="size-3.5 shrink-0 text-[var(--success)]" />
                          <span>{t('admin.skills.packageApplied', { pkg: pkg.packageId })}</span>
                        </>
                      ) : (
                        <>
                          <PlusIcon className="size-3.5 shrink-0" />
                          <span>{t('admin.skills.usePackage', { pkg: pkg.packageId })}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
