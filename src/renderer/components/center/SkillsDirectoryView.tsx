import { useState, type ReactElement, type SubmitEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type {
  ClientSkillItem,
  SkillPackageItem,
  SkillPackagesResponse,
  UpsertSkillPackageRequest,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../styles/twTokens';
import {
  AntigravityBadgeIcon,
  CodexBadgeIcon,
  FolderSettingsIcon,
  PackageBoxIcon,
  SearchIcon,
  SettingsIcon,
} from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';
import { SkillPackageModal, type SelectableSkillOption } from './SkillPackageModal';
import { ClientSkillsAccordion, SkillPackagesGrid } from './SkillPackagesSection';

export interface SkillsDirectoryViewProps {
  readonly skills: readonly WorkspaceSkillView[];
  readonly equippedSkillIds: readonly string[];
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly skillPackagesMeta?: SkillPackagesResponse | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl?: string | undefined;
  readonly truncated?: boolean | undefined;
  readonly errorMessage: string | null;
  readonly onToggleEquipSkill: (skillId: string) => void;
  readonly onApplySkillPackage?: ((pkg: SkillPackageItem) => void) | undefined;
  readonly onUpsertSkillPackage?: ((req: UpsertSkillPackageRequest) => Promise<void>) | undefined;
  readonly onDeleteSkillPackage?: ((packageId: string) => Promise<void>) | undefined;
  readonly onOpenProjectMcp?: (() => void) | undefined;
  readonly onOpenGlobalMcp?: (() => void) | undefined;
  readonly onRefreshSkills: () => void;
}

type ScopeFilter = 'codex' | 'antigravity' | 'packages';

const CORE_SKILL_PACKAGE_NAME = '$code_core_skills';

const SCOPE_TABS = [
  { id: 'codex', labelKey: 'pages.skillsTabCodex' },
  { id: 'antigravity', labelKey: 'pages.skillsTabAntigravity' },
  { id: 'packages', labelKey: 'pages.skillsTabPackages' },
] as const satisfies readonly { readonly id: ScopeFilter; readonly labelKey: string }[];

function collectSelectableSkills(
  codexSkills: readonly ClientSkillItem[],
  antigravitySkills: readonly ClientSkillItem[],
  skills: readonly WorkspaceSkillView[],
): readonly SelectableSkillOption[] {
  const map = new Map<string, { hasCodex: boolean; hasAgy: boolean }>();
  for (const sk of codexSkills) {
    const prev = map.get(sk.id);
    map.set(sk.id, { hasCodex: true, hasAgy: prev?.hasAgy ?? false });
  }
  for (const sk of antigravitySkills) {
    const prev = map.get(sk.id);
    map.set(sk.id, { hasCodex: prev?.hasCodex ?? false, hasAgy: true });
  }
  for (const sk of skills) {
    if (!map.has(sk.id)) map.set(sk.id, { hasCodex: false, hasAgy: true });
  }
  return Array.from(map.entries()).map(([id, flags]) => ({
    id,
    clientBadge:
      flags.hasCodex && flags.hasAgy ? 'Codex+AGY' : flags.hasCodex ? 'Codex' : 'AGY',
  }));
}

function filterClientSkills(
  items: readonly ClientSkillItem[],
  normalizedQuery: string,
): readonly ClientSkillItem[] {
  if (normalizedQuery.length === 0) return items;
  return items.filter(
    (skill) =>
      skill.id.toLowerCase().includes(normalizedQuery) ||
      skill.name.toLowerCase().includes(normalizedQuery) ||
      skill.description.toLowerCase().includes(normalizedQuery),
  );
}

function deriveCodexSkills(
  skillPackagesMeta: SkillPackagesResponse | null | undefined,
  skills: readonly WorkspaceSkillView[],
): readonly ClientSkillItem[] {
  if (skillPackagesMeta?.codexSkills !== undefined) return skillPackagesMeta.codexSkills;
  return skills
    .filter((s) => s.scope === 'workspace')
    .map((s): ClientSkillItem => ({
      id: s.id,
      name: s.name,
      client: 'codex',
      description: s.description,
      sourcePath: s.relativePath,
    }));
}

function deriveAntigravitySkills(
  skillPackagesMeta: SkillPackagesResponse | null | undefined,
  skills: readonly WorkspaceSkillView[],
): readonly ClientSkillItem[] {
  if (skillPackagesMeta?.antigravitySkills !== undefined) return skillPackagesMeta.antigravitySkills;
  return skills.map((s): ClientSkillItem => ({
    id: s.id,
    name: s.name,
    client: 'antigravity',
    description: s.description,
    sourcePath: s.relativePath,
  }));
}

function useSkillPackageForm({
  onUpsertSkillPackage,
  onDeleteSkillPackage,
}: {
  readonly onUpsertSkillPackage: ((req: UpsertSkillPackageRequest) => Promise<void>) | undefined;
  readonly onDeleteSkillPackage: ((packageId: string) => Promise<void>) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [editingMode, setEditingMode] = useState(false);
  const [pkgIdInput, setPkgIdInput] = useState('');
  const [pkgNameInput, setPkgNameInput] = useState('');
  const [pkgDescInput, setPkgDescInput] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<readonly string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const openNew = (): void => {
    setEditingMode(false);
    setPkgIdInput('');
    setPkgNameInput('');
    setPkgDescInput('');
    setSelectedSkills([]);
    setOpen(true);
  };

  const openEdit = (pkg: SkillPackageItem): void => {
    setEditingMode(true);
    setPkgIdInput(pkg.packageId);
    setPkgNameInput(pkg.displayName);
    setPkgDescInput(pkg.description);
    setSelectedSkills([...pkg.skillIds]);
    setOpen(true);
  };

  const removeSkillFromPackage = async (
    pkg: SkillPackageItem,
    skillIdToRemove: string,
  ): Promise<void> => {
    const remaining = pkg.skillIds.filter((s) => s !== skillIdToRemove);
    if (remaining.length === 0) {
      await onDeleteSkillPackage?.(pkg.packageId);
      return;
    }
    await onUpsertSkillPackage?.({
      packageId: pkg.packageId,
      displayName: pkg.displayName,
      description: pkg.description,
      skillIds: remaining,
    });
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const cleanedSlug = pkgIdInput.trim().replace(/^\$+/, '').replace(/\s+/g, '_').toLowerCase();
    if (cleanedSlug.length === 0 || selectedSkills.length === 0) return;
    setIsSaving(true);
    try {
      await onUpsertSkillPackage?.({
        packageId: cleanedSlug,
        displayName: pkgNameInput.trim().length > 0 ? pkgNameInput.trim() : cleanedSlug,
        description:
          pkgDescInput.trim().length > 0 ? pkgDescInput.trim() : `$${cleanedSlug} 묶음 스킬 패키지`,
        skillIds: selectedSkills,
      });
      setOpen(false);
      setEditingMode(false);
      setPkgIdInput('');
      setPkgNameInput('');
      setPkgDescInput('');
    } finally {
      setIsSaving(false);
    }
  };

  return {
    open,
    editingMode,
    isSaving,
    pkgIdInput,
    pkgNameInput,
    pkgDescInput,
    selectedSkills,
    setPkgIdInput,
    setPkgNameInput,
    setPkgDescInput,
    setSelectedSkills,
    openNew,
    openEdit,
    close: (): void => { setOpen(false); },
    removeSkillFromPackage,
    handleSubmit,
  };
}

function SkillsDirectoryHeader({
  trimmedProjectName,
  isLoading,
  gatewayOnline,
  onOpenProjectMcp,
  onOpenGlobalMcp,
  onOpenNewPackage,
  onRefreshSkills,
}: {
  readonly trimmedProjectName: string;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly onOpenProjectMcp: (() => void) | undefined;
  readonly onOpenGlobalMcp: (() => void) | undefined;
  readonly onOpenNewPackage: () => void;
  readonly onRefreshSkills: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--card-border)] pb-3">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--foreground)]">
          {t('pages.skillsTitle')}
        </h2>
        <p className="text-xs text-[var(--muted-foreground)]">
          <Trans
            i18nKey="admin.skills.pageDescription"
            values={{ name: CORE_SKILL_PACKAGE_NAME }}
            components={{ code: <code className="font-mono text-[var(--foreground)]" /> }}
          />
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {trimmedProjectName.length > 0 && onOpenProjectMcp !== undefined ? (
          <button
            type="button"
            data-testid="skills-open-project-mcp-btn"
            onClick={onOpenProjectMcp}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <FolderSettingsIcon className="h-3.5 w-3.5" />
            <span>{t('admin.skills.openProjectMcp', { name: trimmedProjectName })}</span>
          </button>
        ) : null}
        {onOpenGlobalMcp !== undefined ? (
          <button
            type="button"
            data-testid="skills-open-global-mcp-btn"
            onClick={onOpenGlobalMcp}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>{t('admin.skills.openGlobalMcp')}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onOpenNewPackage}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          <PackageBoxIcon className="h-3.5 w-3.5" />
          <span>{t('admin.skills.createPackage')}</span>
        </button>
        <button
          type="button"
          onClick={onRefreshSkills}
          disabled={isLoading || !gatewayOnline}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          {isLoading ? t('common.syncing') : t('common.refresh')}
        </button>
      </div>
    </div>
  );
}

function SkillsScopeToolbar({
  scopeFilter,
  searchQuery,
  onSelectScope,
  onSearchChange,
}: {
  readonly scopeFilter: ScopeFilter;
  readonly searchQuery: string;
  readonly onSelectScope: (scope: ScopeFilter) => void;
  readonly onSearchChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex items-center gap-1 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] p-1">
        {SCOPE_TABS.map((tab) => {
          const active = scopeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`skills-tab-${tab.id}`}
              onClick={() => { onSelectScope(tab.id); }}
              className={`cursor-pointer rounded-xl px-3 py-1 text-xs font-medium transition-colors duration-150 ${TW_FOCUS_RING} ${
                active
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      <div className="flex min-w-[220px] items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5">
        <SearchIcon className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => { onSearchChange(event.target.value); }}
          placeholder={t('pages.skillsSearch')}
          aria-label={t('pages.skillsSearchAria')}
          className="w-full bg-transparent text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
        />
      </div>
    </div>
  );
}

/** Codex-style Skills directory (Codex & Antigravity skills + SQLite Skill Packages). */
export function SkillsDirectoryView({
  skills,
  equippedSkillIds,
  skillPackages,
  skillPackagesMeta,
  activeProjectName,
  isLoading,
  gatewayOnline,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  truncated = false,
  errorMessage,
  onToggleEquipSkill,
  onApplySkillPackage,
  onUpsertSkillPackage,
  onDeleteSkillPackage,
  onOpenProjectMcp,
  onOpenGlobalMcp,
  onRefreshSkills,
}: SkillsDirectoryViewProps): ReactElement {
  const { t } = useTranslation();
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('codex');
  const [searchQuery, setSearchQuery] = useState('');
  const [codexSkillsOpen, setCodexSkillsOpen] = useState(true);
  const [antigravitySkillsOpen, setAntigravitySkillsOpen] = useState(true);
  const pkgForm = useSkillPackageForm({ onUpsertSkillPackage, onDeleteSkillPackage });

  const effectivePackages = skillPackages ?? skillPackagesMeta?.packages ?? [];
  const rawCodexSkills = deriveCodexSkills(skillPackagesMeta, skills);
  const rawAntigravitySkills = deriveAntigravitySkills(skillPackagesMeta, skills);
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredCodexSkills = filterClientSkills(rawCodexSkills, normalizedQuery);
  const filteredAntigravitySkills = filterClientSkills(rawAntigravitySkills, normalizedQuery);
  const allSelectableSkills = collectSelectableSkills(
    rawCodexSkills,
    rawAntigravitySkills,
    skills,
  );
  const offlineLabel = t('admin.skills.gatewayOffline', { url: gatewayUrl });

  const handleApplyPackage = (pkg: SkillPackageItem): void => {
    if (onApplySkillPackage !== undefined) {
      onApplySkillPackage(pkg);
      return;
    }
    for (const sid of pkg.skillIds) {
      if (!equippedSkillIds.includes(sid)) onToggleEquipSkill(sid);
    }
  };

  return (
    <section
      aria-label={t('pages.skillsAria')}
      className="codex-scroll flex-1 overflow-y-auto px-8 py-6"
    >
      <div className="w-full space-y-6">
        <SkillsDirectoryHeader
          trimmedProjectName={activeProjectName?.trim() ?? ''}
          isLoading={isLoading}
          gatewayOnline={gatewayOnline}
          onOpenProjectMcp={onOpenProjectMcp}
          onOpenGlobalMcp={onOpenGlobalMcp}
          onOpenNewPackage={pkgForm.openNew}
          onRefreshSkills={onRefreshSkills}
        />

        <SkillsScopeToolbar
          scopeFilter={scopeFilter}
          searchQuery={searchQuery}
          onSelectScope={setScopeFilter}
          onSearchChange={setSearchQuery}
        />

        {scopeFilter === 'packages' ? (
          <SkillPackagesGrid
            packages={effectivePackages}
            equippedSkillIds={equippedSkillIds}
            canEdit={onUpsertSkillPackage !== undefined}
            canDelete={onDeleteSkillPackage !== undefined}
            onCreateNew={pkgForm.openNew}
            onApply={handleApplyPackage}
            onEdit={pkgForm.openEdit}
            onDelete={(packageId) => { void onDeleteSkillPackage?.(packageId); }}
            onRemoveSkill={(pkg, sid) => { void pkgForm.removeSkillFromPackage(pkg, sid); }}
          />
        ) : null}

        {truncated ? (
          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-2 text-xs text-[var(--muted-foreground)]">
            {t('admin.skills.truncated')}
          </div>
        ) : null}

        {errorMessage !== null ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3.5 py-2.5 text-xs text-[var(--error)]"
          >
            {errorMessage}
          </div>
        ) : null}

        {scopeFilter === 'codex' ? (
          <div className="space-y-3.5" data-testid="client-skills-accordions">
            <ClientSkillsAccordion
              testId="codex-skills-list"
              title={t('admin.skills.codexSkillsList')}
              emptyLabel={gatewayOnline ? t('admin.skills.noCodexMatches') : offlineLabel}
              icon={<CodexBadgeIcon className="h-4 w-4" />}
              open={codexSkillsOpen}
              items={filteredCodexSkills}
              onToggleOpen={() => { setCodexSkillsOpen((prev) => !prev); }}
            />
          </div>
        ) : null}

        {scopeFilter === 'antigravity' ? (
          <div className="space-y-3.5" data-testid="client-skills-accordions">
            <ClientSkillsAccordion
              testId="antigravity-skills-list"
              title={t('admin.skills.antigravitySkillsList')}
              emptyLabel={gatewayOnline ? t('admin.skills.noAntigravityMatches') : offlineLabel}
              icon={<AntigravityBadgeIcon className="h-4 w-4" />}
              open={antigravitySkillsOpen}
              items={filteredAntigravitySkills}
              onToggleOpen={() => { setAntigravitySkillsOpen((prev) => !prev); }}
            />
          </div>
        ) : null}
      </div>

      <SkillPackageModal
        open={pkgForm.open}
        editingMode={pkgForm.editingMode}
        isSaving={pkgForm.isSaving}
        pkgIdInput={pkgForm.pkgIdInput}
        pkgNameInput={pkgForm.pkgNameInput}
        pkgDescInput={pkgForm.pkgDescInput}
        selectedSkills={pkgForm.selectedSkills}
        selectableSkills={allSelectableSkills}
        onChangeId={pkgForm.setPkgIdInput}
        onChangeName={pkgForm.setPkgNameInput}
        onChangeDesc={pkgForm.setPkgDescInput}
        setSelectedSkills={pkgForm.setSelectedSkills}
        onClose={pkgForm.close}
        onSubmit={pkgForm.handleSubmit}
      />
    </section>
  );
}
