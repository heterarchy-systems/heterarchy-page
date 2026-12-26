import type { ReactElement, RefObject } from 'react';
import { Command } from 'cmdk';
import { useTranslation } from 'react-i18next';
import type { SkillPackageItem } from '../../api/types';
import type { ComposerSlashAction, WorkspaceSkillView } from '../types/uiModels';
import type { PopoverOption, TriggerMatch } from './useComposerDraftAndAttachments';

const GROUP_HEADING_CLASS =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[var(--muted-foreground)]';

export interface ComposerUnifiedSkillPopoverProps {
  readonly open: boolean;
  readonly popoverContainerRef: RefObject<HTMLDivElement | null>;
  readonly trigger: TriggerMatch | null;
  readonly activeValue: string;
  readonly orderedOptions: readonly PopoverOption[];
  readonly matchingPackages: readonly SkillPackageItem[];
  readonly matchingSkills: readonly WorkspaceSkillView[];
  readonly matchingActions: readonly ComposerSlashAction[];
  readonly onValueChange: (value: string) => void;
  readonly onSelectPackage: (pkg: SkillPackageItem) => void;
  readonly onSelectSkill: (skillId: string) => void;
  readonly onSelectAction: (actionId: string) => void;
}

/** Unified `$` / `/` cmdk skill package, skill, and slash-action popover. */
export function ComposerUnifiedSkillPopover({
  open,
  popoverContainerRef,
  trigger,
  activeValue,
  orderedOptions,
  matchingPackages,
  matchingSkills,
  matchingActions,
  onValueChange,
  onSelectPackage,
  onSelectSkill,
  onSelectAction,
}: ComposerUnifiedSkillPopoverProps): ReactElement | null {
  const { t } = useTranslation();
  if (!open) {
    return null;
  }

  return (
    <div
      ref={popoverContainerRef}
      data-testid="unified-skill-popover"
      className="absolute left-0 bottom-full mb-2 w-96 max-w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-floating)] p-1.5 z-30"
    >
      <Command
        label={t('composer.popoverLabel')}
        shouldFilter={false}
        value={activeValue}
        onValueChange={onValueChange}
      >
        <div className="px-2.5 py-1 text-[11px] font-mono text-[var(--muted-foreground)] border-b border-[var(--card-border)] flex items-center justify-between">
          <span>{t('composer.popoverTitle')}</span>
          {trigger !== null ? <span>trigger: {trigger.prefix}{trigger.query}</span> : null}
        </div>

        <Command.List className="max-h-64 overflow-y-auto codex-scroll py-1 space-y-1">
          {orderedOptions.length === 0 ? (
            <Command.Empty className="px-3 py-3 text-xs text-[var(--muted-foreground)] text-center">
              {t('composer.noMatches')}
            </Command.Empty>
          ) : null}

          {matchingPackages.length > 0 ? (
            <Command.Group heading={t('composer.packagesHeading')} className={GROUP_HEADING_CLASS}>
              {matchingPackages.map((pkg) => {
                const itemValue = `package:${pkg.packageId}`;
                const isActive = activeValue === itemValue;
                return (
                  <Command.Item
                    key={itemValue}
                    value={itemValue}
                    data-popover-active={isActive ? 'true' : 'false'}
                    onSelect={() => {
                      onSelectPackage(pkg);
                    }}
                    className={
                      isActive
                        ? 'px-2.5 py-2 rounded-xl bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                        : 'px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                    }
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-[var(--foreground)] truncate">
                        ${pkg.packageId}{' '}
                        <span className="font-normal text-[var(--muted-foreground)]">
                          · {pkg.displayName}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--muted-foreground)] truncate">
                        {pkg.skillIds.map((s) => `$${s}`).join(', ')}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--card-border)] text-[var(--foreground)] shrink-0">
                      {pkg.skillIds.length} skills
                    </span>
                  </Command.Item>
                );
              })}
            </Command.Group>
          ) : null}

          {matchingSkills.length > 0 ? (
            <Command.Group heading={t('composer.skillsHeading')} className={GROUP_HEADING_CLASS}>
              {matchingSkills.map((skill) => {
                const itemValue = `skill:${skill.id}`;
                const isActive = activeValue === itemValue;
                return (
                  <Command.Item
                    key={itemValue}
                    value={itemValue}
                    data-popover-active={isActive ? 'true' : 'false'}
                    onSelect={() => {
                      onSelectSkill(skill.id);
                    }}
                    className={
                      isActive
                        ? 'px-2.5 py-2 rounded-xl bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                        : 'px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                    }
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-[var(--foreground)] truncate">
                        ${skill.id}{' '}
                        <span className="font-normal text-[var(--muted-foreground)]">
                          / {skill.id}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--muted-foreground)] truncate">
                        {skill.description.length > 0 ? skill.description : skill.name}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)] shrink-0">
                      {skill.scope}
                    </span>
                  </Command.Item>
                );
              })}
            </Command.Group>
          ) : null}

          {matchingActions.length > 0 ? (
            <Command.Group heading={t('composer.actionsHeading')} className={GROUP_HEADING_CLASS}>
              {matchingActions.map((action) => {
                const isActive = activeValue === action.id;
                return (
                  <Command.Item
                    key={action.id}
                    value={action.id}
                    data-popover-active={isActive ? 'true' : 'false'}
                    onSelect={() => {
                      onSelectAction(action.id);
                    }}
                    className={
                      isActive
                        ? 'px-2.5 py-1.5 rounded-xl bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                        : 'px-2.5 py-1.5 rounded-xl hover:bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                    }
                  >
                    <span className="font-mono text-xs font-medium text-[var(--foreground)]">
                      {action.label}
                    </span>
                    <span className="text-xs text-[var(--muted-foreground)] truncate">
                      {action.description}
                    </span>
                  </Command.Item>
                );
              })}
            </Command.Group>
          ) : null}
        </Command.List>
      </Command>
    </div>
  );
}
