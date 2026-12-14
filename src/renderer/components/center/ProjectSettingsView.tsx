import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleProjectItem, SkillPackageItem } from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { FolderSettingsIcon, SettingsIcon } from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import {
  McpCatalogSettingsCard,
  type McpCatalogClient,
} from '../settings/McpCatalogSettingsCard';
import { ProjectFolderSkillsPanel } from '../settings/ProjectFolderSkillsPanel';
import {
  SystemHealthDoctorPanel,
  type SystemHealthClient,
} from '../system-health/SystemHealthDoctorPanel';
import type { WorkspaceSkillView } from '../types/uiModels';
import type { SettingsSectionId } from './SettingsView';

export type ProjectSettingsSectionId = 'mcp' | 'skills' | 'diagnostics';

export interface ProjectSettingsViewProps {
  readonly project: ConsoleProjectItem;
  readonly projects: readonly ConsoleProjectItem[];
  readonly client: SystemHealthClient & McpCatalogClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skills: readonly WorkspaceSkillView[];
  readonly equippedSkillIds: readonly string[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly initialSection?: ProjectSettingsSectionId | undefined;
  readonly sectionNonce?: number | undefined;
  readonly onToggleEquipSkill: (skillId: string) => void;
  readonly onApplySkillPackage: (pkg: SkillPackageItem) => void;
  readonly onRefreshSkills: () => void;
  readonly onOpenSkillsDirectory: () => void;
  readonly onOpenGlobalSettings: (section?: SettingsSectionId) => void;
}

const PROJECT_SETTINGS_SECTIONS = [
  { id: 'mcp', labelKey: 'projectSettings.sectionMcp' },
  { id: 'skills', labelKey: 'projectSettings.sectionSkills' },
  { id: 'diagnostics', labelKey: 'projectSettings.sectionDiagnostics' },
] as const satisfies readonly {
  readonly id: ProjectSettingsSectionId;
  readonly labelKey: string;
}[];

function FolderIdentitySummaryCard({
  project,
}: {
  readonly project: ConsoleProjectItem;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      data-testid="project-settings-folder-identity"
      className={`${TW_CARD} space-y-3 p-5 text-xs`}
    >
      <h3 className="text-sm font-semibold text-[var(--foreground)]">
        {t('projectSettings.identityTitle')}
      </h3>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-0.5">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('projectSettings.hostPathLabel')}
          </dt>
          <dd className="break-all font-mono text-[11px] text-[var(--foreground)]">
            {project.hostPath}
          </dd>
        </div>
        <div className="space-y-0.5">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('projectSettings.workspaceIdLabel')}
          </dt>
          <dd className="break-all font-mono text-[11px] text-[var(--foreground)]">
            {project.workspaceId}
          </dd>
        </div>
        <div className="space-y-0.5">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('projectSettings.projectIdLabel')}
          </dt>
          <dd className="break-all font-mono text-[11px] text-[var(--foreground)]">
            {project.projectId}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** Dedicated Current-Folder Settings workbench locked to the active open project folder. */
export function ProjectSettingsView({
  project,
  projects,
  client,
  gatewayHealth,
  skills,
  equippedSkillIds,
  skillPackages,
  initialSection,
  sectionNonce,
  onToggleEquipSkill,
  onApplySkillPackage,
  onRefreshSkills,
  onOpenSkillsDirectory,
  onOpenGlobalSettings,
}: ProjectSettingsViewProps): ReactElement {
  const { t } = useTranslation();
  const [section, setSection] = useState<ProjectSettingsSectionId>(initialSection ?? 'mcp');
  const [syncedNav, setSyncedNav] = useState({ initialSection, sectionNonce });

  if (
    initialSection !== syncedNav.initialSection ||
    sectionNonce !== syncedNav.sectionNonce
  ) {
    setSyncedNav({ initialSection, sectionNonce });
    if (initialSection !== undefined) setSection(initialSection);
  }

  return (
    <section
      data-testid="project-settings-view"
      aria-label={t('projectSettings.aria', { name: project.displayName })}
      className="codex-scroll flex-1 overflow-y-auto px-6 py-6"
    >
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--card-border)] pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--link-soft)] text-[var(--link)]">
              <FolderSettingsIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-semibold text-[var(--foreground)]">
                  {t('projectSettings.title', { name: project.displayName })}
                </h2>
                <span className="rounded-full bg-[var(--link-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--link)]">
                  {t('projectSettings.currentFolderBadge')}
                </span>
              </div>
              <p
                title={project.hostPath}
                className="mt-0.5 truncate font-mono text-xs text-[var(--muted-foreground)]"
              >
                {project.hostPath}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="open-global-settings-from-project-btn"
            onClick={() => {
              onOpenGlobalSettings();
            }}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} shrink-0 cursor-pointer`}
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>{t('projectSettings.openGlobalSettings')}</span>
          </button>
        </header>

        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <aside className="w-full shrink-0 md:w-52">
            <div
              role="tablist"
              aria-label={t('projectSettings.sectionsAria')}
              className="flex flex-wrap gap-1 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2 md:sticky md:top-0 md:flex-col"
            >
              {PROJECT_SETTINGS_SECTIONS.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`project-settings-section-${item.id}`}
                    onClick={() => {
                      setSection(item.id);
                    }}
                    className={`cursor-pointer rounded-xl px-3 py-1.5 text-left text-xs transition-colors duration-150 md:w-full ${TW_FOCUS_RING} ${
                      active
                        ? 'bg-[var(--card)] font-semibold text-[var(--foreground)] shadow-xs'
                        : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/70 hover:text-[var(--foreground)]'
                    }`}
                  >
                    {t(item.labelKey)}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="min-w-0 flex-1 space-y-5">
            <McpCatalogSettingsCard
              active={section === 'mcp'}
              scopeMode="project"
              client={client}
              gatewayHealth={gatewayHealth}
              projects={projects}
              activeWorkspaceId={project.workspaceId}
              activeProjectName={project.displayName}
              activeHostPath={project.hostPath}
              onOpenCounterpartScope={() => {
                onOpenGlobalSettings('mcp');
              }}
            />

            {section === 'skills' ? (
              <ProjectFolderSkillsPanel
                projectName={project.displayName}
                skills={skills}
                equippedSkillIds={equippedSkillIds}
                skillPackages={skillPackages}
                onToggleEquipSkill={onToggleEquipSkill}
                onApplySkillPackage={onApplySkillPackage}
                onRefreshSkills={onRefreshSkills}
                onOpenSkillsDirectory={onOpenSkillsDirectory}
              />
            ) : null}

            {section === 'diagnostics' ? (
              <div className="space-y-5">
                <FolderIdentitySummaryCard project={project} />
                <SystemHealthDoctorPanel
                  key={project.projectId}
                  client={client}
                  gatewayHealth={gatewayHealth}
                  projectId={project.projectId}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
