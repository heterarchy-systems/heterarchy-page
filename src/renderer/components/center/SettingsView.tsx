import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../styles/twTokens';
import { FolderSettingsIcon, RefreshIcon, SettingsIcon } from '../icons/MonolineIcons';
import { McpCatalogSettingsCard } from '../settings/McpCatalogSettingsCard';
import {
  SettingsSectionPanel,
  SettingsSidebarNav,
  type SettingsSectionId,
  type SettingsViewProps,
} from '../settings/SettingsViewPanels';

export type { SettingsSectionId, SettingsViewProps } from '../settings/SettingsViewPanels';

/** Feature-separated Global Settings workbench (shared across all project folders). */
export function SettingsView(props: SettingsViewProps): ReactElement {
  const { t } = useTranslation();
  const {
    initialSection,
    sectionNonce,
    discussionPersonas,
    gatewayHealth,
    onRefreshDiscussionPersonas,
    activeWorkspaceId,
    activeProjectName,
    onOpenProjectSettings,
  } = props;
  const [section, setSection] = useState<SettingsSectionId>(initialSection ?? 'appearance');
  const [syncedNav, setSyncedNav] = useState({ initialSection, sectionNonce });
  const autoRequestedPersonasRef = useRef(false);

  if (
    initialSection !== syncedNav.initialSection ||
    sectionNonce !== syncedNav.sectionNonce
  ) {
    setSyncedNav({ initialSection, sectionNonce });
    if (initialSection !== undefined) setSection(initialSection);
  }

  useEffect(() => {
    if (discussionPersonas !== undefined && discussionPersonas.length > 0) {
      autoRequestedPersonasRef.current = true;
      return;
    }
    if (
      section === 'personas' &&
      gatewayHealth === 'online' &&
      !autoRequestedPersonasRef.current &&
      onRefreshDiscussionPersonas !== undefined
    ) {
      autoRequestedPersonasRef.current = true;
      onRefreshDiscussionPersonas();
    }
  }, [discussionPersonas, gatewayHealth, onRefreshDiscussionPersonas, section]);

  const trimmedProjectName = activeProjectName?.trim() ?? '';
  const showProjectSettingsLink =
    (activeWorkspaceId?.trim().length ?? 0) > 0 &&
    trimmedProjectName.length > 0 &&
    onOpenProjectSettings !== undefined;

  return (
    <section
      aria-label={t('settings.aria')}
      className="codex-scroll flex-1 overflow-y-auto px-6 py-6"
    >
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--card-border)] pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--foreground)]">
              <SettingsIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[var(--foreground)]">
                  {t('settings.title')}
                </h2>
                <span className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                  {t('settings.globalScopeBadge')}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                {t('launcher.shared')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showProjectSettingsLink ? (
              <button
                type="button"
                data-testid="open-project-settings-from-global-btn"
                onClick={onOpenProjectSettings}
                className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
              >
                <FolderSettingsIcon className="h-3.5 w-3.5" />
                <span>{t('settings.openProjectSettings', { name: trimmedProjectName })}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={props.onRetryGateway}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>{t('settings.checkConnection')}</span>
            </button>
            <button
              type="button"
              onClick={props.onRefreshLogs}
              disabled={props.isLoadingLogs}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>
                {props.isLoadingLogs ? t('settings.loadingLogs') : t('settings.refreshLogs')}
              </span>
            </button>
          </div>
        </header>

        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <SettingsSidebarNav
            section={section}
            onSelect={(next) => {
              setSection(next);
              if (next === 'cli') props.quotaUsage?.refresh();
              if (next === 'personas') props.onRefreshDiscussionPersonas?.();
            }}
          />

          <div className="min-w-0 flex-1 space-y-5">
            <McpCatalogSettingsCard
              active={section === 'mcp'}
              scopeMode="global"
              client={props.client}
              gatewayHealth={props.gatewayHealth}
              projects={props.projects}
              activeWorkspaceId={props.activeWorkspaceId}
              activeProjectName={props.activeProjectName}
              onOpenCounterpartScope={props.onOpenProjectSettings}
            />
            <SettingsSectionPanel section={section} props={props} />
          </div>
        </div>
      </div>
    </section>
  );
}
